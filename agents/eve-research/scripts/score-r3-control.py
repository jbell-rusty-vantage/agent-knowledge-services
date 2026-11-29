"""Summarize the frozen retrieval control and the original Eve Cypher arm."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import json
import statistics

ROOT = Path(__file__).resolve().parents[1] / "results"
REPORT = ROOT / "r3-forms-experiment"


def rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8-sig").splitlines() if line]


def mean(values):
    return round(statistics.mean(values), 4) if values else None


def write_lines(path, records):
    path.write_bytes(("\n".join(json.dumps(r, ensure_ascii=False) for r in records) + "\n").encode())


scores = []
for cohort, previous in (("dx", "r2-dx-adjudication-2026-11"), ("science", "r2-supplement-science-2026-11")):
    questions = rows(ROOT / previous / "retrieval/questions.jsonl")
    source_uris = {r["id"]: r.get("url") for r in rows(ROOT / previous / "ledger.jsonl") if r["kind"] == "source"}
    gold_sources = defaultdict(set)
    for claim in rows(ROOT / previous / "ledger.jsonl"):
        if claim["kind"] == "claim" and claim.get("verification", {}).get("status") == "resolved":
            gold_sources[claim["id"]].update(source_uris[s] for s in claim.get("sourceIds", []) if source_uris.get(s))
    grades = {r["qid"]: r for r in rows(ROOT / f"r3-control-grade-{cohort}-20261123/grades.jsonl")}
    for arm in ("R1", "R2"):
        evidence = {r["id"]: r for r in rows(REPORT / f"control-{arm.lower()}.jsonl")}
        answers = {r["qid"]: r for r in rows(ROOT / f"r3-control-{cohort}-{arm.lower()}-20261123/answers.jsonl")}
        assert len(questions) == len(answers) == len(grades)
        for q in questions:
            qid = q.get("id") or q["questionId"]
            bit = sha256(f"{cohort}/{qid}".encode()).digest()[0] % 2
            answer, grade = answers[qid], grades[qid]["AB"[bit if arm == "R1" else 1-bit]]
            gold = set().union(*(gold_sources[k] for k in q.get("goldClaimIds", q.get("gold_claim_ids", []))))
            cited = set(answer["returnedIds"])
            valid = cited & evidence.keys()
            locators = set(answer["locatorIds"])
            paths = [(loc, uri) for uid in valid for loc, uri in evidence[uid].get("e", [])]
            returned_sources = {uri for loc, uri in paths if loc in locators}
            scores.append(dict(cohort=cohort, qid=qid, arm=arm, questionClass=q["class"], correct=grade["correct"],
                               abstained=answer["abstained"], bothSides=grade["bothSides"], graderReason=grade["reason"],
                               sourceRecall=len(returned_sources & gold)/len(gold) if gold else None,
                               citedIdValidity=len(valid)/len(cited) if cited else None,
                               invalidIds=sorted(cited-valid),
                               orphanLocatorIds=sorted(locators-{loc for loc, _ in paths})))
    original = {r["qid"]:r for r in rows(ROOT / f"r3-retrieval-{cohort}-20261123/runs.jsonl") if r["arm"]=="R3"}
    answers = {r["qid"]:r for r in rows(ROOT / f"r3-control-{cohort}-r3-20261123/answers.jsonl")}
    grades = {r["qid"]:r for r in rows(ROOT / f"r3-control-grade-{cohort}-r3-20261123/grades.jsonl")}
    assert len(original)==len(questions)==len(grades)==len(answers)
    projection = (REPORT / f"control-r3-{cohort}.jsonl").read_text(encoding="utf8")
    for q in questions:
        qid = q.get("id") or q["questionId"]
        r,answer,grade = original[qid],answers[qid],grades[qid]
        assert r["executed"]
        cited = set(answer["returnedIds"])
        valid = {uid for uid in cited if str(uid).split(":")[-1] in projection}
        gold = set().union(*(gold_sources[k] for k in q.get("goldClaimIds", q.get("gold_claim_ids", []))))
        cited_locs = {str(uid).split(":")[-1] for uid in answer.get("locatorIds",[]) if uid}
        found = set()
        # Count a source only when a projected data row contains BOTH the cited locator and the URL.
        for line in projection.splitlines():
            if any(uid in line for uid in cited_locs):
                found.update(uri for uri in gold if json.dumps(uri,ensure_ascii=False) in line)
        scores.append(dict(cohort=cohort, qid=qid, arm="R3", questionClass=q["class"], correct=grade["correct"],
                           abstained=answer["abstained"], bothSides=grade["bothSides"], graderReason=grade["reason"],
                           sourceRecall=len(found)/len(gold) if gold else None,
                           citedIdValidity=len(valid)/len(cited) if cited else None,invalidIds=sorted(cited-valid),
                           originalSelfScoredCorrect=r["scores"]["answer_correct"]))

assert len(scores) == 216 == len({(r["cohort"],r["qid"],r["arm"]) for r in scores})
write_lines(REPORT / "scored-rows.jsonl", scores)
summary = []
for cohort in ("dx", "science", "combined"):
    for arm in ("R1","R2","R3"):
        group=[r for r in scores if r["arm"]==arm and (cohort=="combined" or r["cohort"]==cohort)]
        answerable=[r for r in group if r["questionClass"]!="absence"]
        absence=[r for r in group if r["questionClass"]=="absence"]
        recall=[r["sourceRecall"] for r in group if r.get("sourceRecall") is not None]
        valid=[r["citedIdValidity"] for r in group if r.get("citedIdValidity") is not None]
        summary.append(dict(cohort=cohort,arm=arm,n=len(group),allCorrect=mean([r["correct"] for r in group]),
                            answerableN=len(answerable),answerableCorrect=mean([r["correct"] for r in answerable]),
                            absenceN=len(absence),absenceCorrect=mean([r["correct"] for r in absence]),
                            abstentionsOnAnswerable=sum(bool(r["abstained"]) for r in answerable),
                            sourceRecallN=len(recall),sourceRecall=mean(recall),
                            citedIdValidityN=len(valid),citedIdValidity=mean(valid),
                            orphanLocatorRows=sum(bool(r.get("orphanLocatorIds")) for r in group),
                            bothSides=sum(r["bothSides"] is True or r["bothSides"]==1 for r in group if r["questionClass"]=="contradiction")))
(REPORT/"scorecard.json").write_bytes((json.dumps(summary,indent=2)+"\n").encode())
for entry in summary[-3:]:
    print(entry)

paired = []
by_key = {(r["qid"],r["arm"]):r for r in scores}
old = rows(ROOT / "r2-retrieval-2-2026-11/retrieval/runs.jsonl")
for strategy,arm in (("S1","R1"),("S2","R2")):
    cohort_rows = [r for r in old if r.get("strategy")==strategy and r.get("executed") and r.get("class")!="absence"
                   and r.get("scores",{}).get("answer_correct") is not None]
    paired.append(dict(strategy=strategy,arm=arm,n=len(cohort_rows),
                       prior=mean([r["scores"]["answer_correct"] for r in cohort_rows]),
                       current=mean([by_key[r["q"],arm]["correct"] for r in cohort_rows])))
(REPORT/"paired-baseline.json").write_bytes((json.dumps(paired,indent=2)+"\n").encode())
