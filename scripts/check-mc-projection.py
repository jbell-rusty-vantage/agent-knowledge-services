"""Read the sibling MC checkout through its own environment. No host or provider is started."""

import ast
import asyncio
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import yaml
from mission_control.adapters.knowledge.candidate_dispatcher import CandidateDispatcher
from mission_control.domain.engine import canonical_json as canon
from mission_control.domain.engine.compiler.compile_types import (
    CatalogItem,
    StageAt,
    TransferProfile,
)
from mission_control.domain.engine.compiler.contracts.contract_resolver import (
    ContractResolver,
)
from mission_control.domain.engine.compiler.manifest_types import (
    OutputContract,
    StageDecl,
    content_type_ref,
)
from mission_control.domain.surface.edge_types import Authority

ks = Path(__file__).resolve().parents[1]
mc = ks.parent / "agentic-mission-control"
assert Path(canon.__file__).resolve().is_relative_to(mc / "src")
seed = mc / "src/mission_control/application/workflow/seed_items"
data = mc / "tests/acceptance/data"
folder = ks / "fixtures/checkpoint-0"
cards = json.loads((ks / "profiles/ai-engineer/content-types.json").read_bytes())
registry = json.loads((ks / "packages/contracts/versions/1.0.0.json").read_bytes())
assert canon.hash_canonical(registry["document"]) == registry["registryHash"]


def item(path):
    return yaml.safe_load(path.read_text(encoding="utf8"))


def pin(record):
    return {**record, "hash": canon.hash_canonical(record["body"])}


def catalog_item(record):
    return CatalogItem(
        record["ref"],
        canon.hash_canonical(record["body"]),
        "active",
        True,
        True,
        True,
        record["body"],
    )


# Extract only the local literal. The provisioning script has live side effects outside this fixture.
tree = ast.parse(
    (mc / "tools/fixtures/graph/rs1_delivery.py").read_text(encoding="utf8")
)
catalog = next(
    fn for fn in tree.body if isinstance(fn, ast.FunctionDef) and fn.name == "catalog"
)
rs1 = next(
    ast.literal_eval(s.value)
    for s in catalog.body
    if isinstance(s, ast.Assign)
    and isinstance(s.targets[0], ast.Name)
    and s.targets[0].id == "report"
)
profiles = [
    item(seed / "contract_profile/report@1.yaml"),
    item(data / "typed_candidate/profile.yaml"),
    {"ref": "contract_profile:fixture-report@1", "body": rs1},
]
transfer = pin(item(seed / "transfer_profile/standard@1.yaml"))
standard = TransferProfile(transfer["ref"], transfer["hash"], **transfer["body"])
inputs = []
for i, profile in enumerate(profiles):
    card = cards[int(i == 2)]
    key = card["key"]
    body = {
        k: card[k] for k in ["key", "title", "purpose", "aliases", "contractProfiles"]
    }
    body["requiredFacets"] = [f["name"] for f in card["facets"] if f["required"]]
    body["landsAs"] = card["submission"]["landsAs"]
    if i != 2:
        assert (
            body
            == item(
                data
                / "typed_candidate/items/content_type/ai-engineer__evidence_report@1.yaml"
            )["body"]
        )
    ref = content_type_ref(key)
    items = {
        ref: catalog_item({"ref": ref, "body": body}),
        profile["ref"]: catalog_item(profile),
    }
    # A candidate stage explicitly narrows the promise to the installed wire ceiling.
    out = OutputContract(
        name="report", profile=profile["ref"], content_type=key, max_bytes=32768
    )
    answer = ContractResolver().resolve_outputs(
        StageDecl("investigate", "agent", outputs=[out]),
        StageAt("investigate", "/workflow/stages/0", frozenset()),
        standard,
        items,
    )
    assert not answer.findings and "report" in answer.outputs, answer.findings
    effective = answer.outputs["report"]
    inputs.append(
        {
            "source": ["seed", "typed_candidate", "rs1"][i],
            "profile": pin(profile),
            "contentType": key,
            "effective": canon.encode_value(effective),
            "contractHash": canon.hash_canonical(effective),
        }
    )

sdk = data / "08_agent_configuration/sdk_research/items"
parts = [
    pin(item(next((sdk / kind).glob(name + "@1.yaml"))))
    for kind, name in [
        ("instruction_part", "source-evidence"),
        ("agent_profile", "release-research"),
        ("harness_profile", "release-worker"),
        ("workflow_profile", "release-workflow"),
        ("transfer_profile", "release-transfer"),
    ]
]
snapshot = {"transfer": transfer, "inputs": inputs, "parts": parts}
path = folder / "mc-inputs.json"
if "--export" in sys.argv:
    path.write_text(
        json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n",
        encoding="utf8",
        newline="\n",
    )
    print("Exported actual MC compiler answers", [x["contractHash"] for x in inputs])
    sys.exit()
assert json.loads(path.read_bytes()) == snapshot, (
    "MC source or resolved contract changed"
)
for name in ("report", "typed_candidate", "rs1"):
    doc = json.loads((folder / (name + ".json")).read_bytes())
    assert canon.hash_canonical(doc["projection"]) == doc["digest"]
    p = doc["projection"]
    source = next(x for x in inputs if x["source"] == p["source"])
    assert (
        p["contractHash"] == source["contractHash"]
        and p["effective"] == source["effective"]
    )
    assert p["profileHash"] == source["profile"]["hash"]
    assert p["cardHash"] == canon.hash_canonical(
        next(c for c in cards if c["key"] == p["key"])
    )
    assert p["registryHash"] == registry["registryHash"]
    assert p["requiredFacets"] == (["topic"] if name == "rs1" else ["subject_entity"])
    print("MC verified", p["profile"], p["effective"]["form"], doc["digest"])


# Read a retained KS service receipt through MC's real candidate dispatcher. The transport and blob
# store are local fixtures. A denied audience must never reach either one.
async def check_receipt():
    frozen = json.loads(
        (ks / "fixtures/operation-baseline/candidate.json").read_bytes()
    )
    request, receipt = frozen["request"], frozen["receipt"]
    ref = receipt["nativeReceiptRef"]
    row = {
        "revision": request["outputRevision"],
        "hash": canon.hash_bytes(request["body"].encode()),
        "size": len(request["body"].encode()),
        "registrationKey": receipt["effect"]["effectKey"],
        "intent": {"audience": "public", "content_type": request["contentType"]},
        "stated": {k: request[k] for k in ("assertions", "facets")},
    }
    host = SimpleNamespace(
        route={
            "content_type": request["contentType"],
            "binding": ref["binding"],
            "ks_tenant": ref["tenant"],
            "max_bytes": 32768,
        },
        scope=SimpleNamespace(tenant="A"),
        custody=SimpleNamespace(get=AsyncMock(return_value=request["body"].encode())),
        operations=SimpleNamespace(invoke=AsyncMock(return_value=("applied", receipt))),
    )
    assert await CandidateDispatcher.dispatch(host, None, row) == (
        "refused",
        {"code": "SCOPE_DENIED", "reason": "candidate_binding"},
    )
    host.custody.get.assert_not_called()
    host.operations.invoke.assert_not_called()
    row["intent"]["audience"] = "named_judges"
    result = await CandidateDispatcher.dispatch(host, None, row)
    assert result == ("registered", receipt), result
    assert host.operations.invoke.call_args.args[-1] == request
    row["revision"] = "00000000-0000-4000-8000-000000000005"
    assert await CandidateDispatcher.dispatch(host, None, row) == (
        "reconciling",
        {"code": "RECEIPT_MISMATCH"},
    )
    print(
        "MC dispatcher verified denied audience before custody, named judges and wrong revision"
    )


asyncio.run(check_receipt())

# U18 profiles are not available here. Exercise the existing MC scoped authority against the
# desired fixture selection. A saved setting must not turn a missing grant into a tool.

jobs = json.loads((folder / "effective-jobs.json").read_bytes())
allow = Authority.read({"grant": "scoped", "operations": jobs["scopedOperations"]})
assert allow.is_scoped and not allow.allows("ingest.apply")
for view in jobs["previews"]:
    assert all(allow.allows(tool["id"]) for tool in view["initial"]["tools"])
