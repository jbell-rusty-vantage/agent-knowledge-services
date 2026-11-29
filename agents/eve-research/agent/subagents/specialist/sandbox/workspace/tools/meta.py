#!/usr/bin/env python3
"""Random-effects meta-analysis (DerSimonian-Laird) with Hedges g, I^2 and leave-one-out.

Input CSV, one row per study, either
  study,yi,vi                      (effect and its variance, any common metric), or
  study,m1,sd1,n1,m2,sd2,n2        (treatment then control arm; Hedges g is computed).
Prints JSON. Usage: python3-stats tools/meta.py trials.csv
"""
import csv, json, math, sys


def hedges_g(m1, sd1, n1, m2, sd2, n2):
    sp = math.sqrt(((n1 - 1) * sd1**2 + (n2 - 1) * sd2**2) / (n1 + n2 - 2))
    d = (m1 - m2) / sp
    j = 1 - 3 / (4 * (n1 + n2) - 9)
    g = j * d
    v = (n1 + n2) / (n1 * n2) + g**2 / (2 * (n1 + n2))
    return g, v * j**2


def dl(studies):
    w = [1 / s["vi"] for s in studies]
    fixed = sum(wi * s["yi"] for wi, s in zip(w, studies)) / sum(w)
    q = sum(wi * (s["yi"] - fixed) ** 2 for wi, s in zip(w, studies))
    df = len(studies) - 1
    c = sum(w) - sum(wi**2 for wi in w) / sum(w)
    tau2 = max(0.0, (q - df) / c) if c > 0 else 0.0
    wr = [1 / (s["vi"] + tau2) for s in studies]
    est = sum(wi * s["yi"] for wi, s in zip(wr, studies)) / sum(wr)
    se = math.sqrt(1 / sum(wr))
    i2 = max(0.0, (q - df) / q) * 100 if q > 0 else 0.0
    z = est / se
    p = math.erfc(abs(z) / math.sqrt(2))
    return {"k": len(studies), "estimate": est, "ci95": [est - 1.96 * se, est + 1.96 * se], "se": se,
            "p": p, "tau2": tau2, "Q": q, "I2_percent": i2}


def main(path):
    studies = []
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            if row.get("yi") not in (None, ""):
                studies.append({"study": row["study"], "yi": float(row["yi"]), "vi": float(row["vi"])})
            else:
                g, v = hedges_g(*(float(row[k]) for k in ("m1", "sd1", "n1", "m2", "sd2", "n2")))
                studies.append({"study": row["study"], "yi": g, "vi": v})
    if len(studies) < 2:
        print(json.dumps({"error": "need at least 2 studies", "studies": studies}))
        return
    out = {"model": "random-effects DerSimonian-Laird", "studies": studies, "pooled": dl(studies)}
    if len(studies) >= 3:
        out["leaveOneOut"] = [{"omitted": s["study"], **dl([t for t in studies if t is not s])} for s in studies]
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
