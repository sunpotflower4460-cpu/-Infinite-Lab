"""Score T3's registered predictions from research/results/tuning.json (written after the run, implements the
prediction text of docs/prereg/2026-12-15c-tuning.md as written)."""
import json

import numpy as np

R = json.load(open("research/results/tuning.json"))
knobs = np.array(R["knobs"])


def idx(v):
    return int(np.argmin(np.abs(knobs - v)))


def a_ok(s):
    return s["with_A"].count("1:1") >= 3


def b_ok(s):
    return s["with_B"].count("1:1") >= 3


def anyone(s):
    return bool(s["with_A"] or s["with_B"])


def ranges(flags):
    out, start = [], None
    for i, f in enumerate(flags):
        if f and start is None:
            start = i
        if not f and start is not None:
            out.append((float(knobs[start]), float(knobs[i - 1])))
            start = None
    if start is not None:
        out.append((float(knobs[start]), float(knobs[-1])))
    return out


res = {}
for K in ("0.0", "0.1", "0.3"):
    ind = R["K"][K]["independent"]
    r = {"A_1to1_ranges": ranges([a_ok(s) for s in ind]), "B_1to1_ranges": ranges([b_ok(s) for s in ind]),
         "nobody_ranges_1.05_1.45": [x for x in ranges([not anyone(s) for s in ind])],
         "other_ratios": sorted({f"{x}" for s in ind for x in s["with_A"] + s["with_B"] if x != "1:1"}),
         "other_ratio_knobs": [float(knobs[i]) for i, s in enumerate(ind)
                               if any(x != "1:1" for x in s["with_A"] + s["with_B"])],
         "A_B_locks": sorted({x for s in ind for x in s["A_B_pairs"]}),
         "at_1.000": ind[idx(1.0)], "at_1.500": ind[idx(1.5)]}
    if K != "0.0":
        for d in ("up", "down"):
            r[f"A_1to1_ranges_{d}"] = ranges([a_ok(s) for s in R["K"][K][d]])
            r[f"A_B_locks_{d}"] = sorted({x for s in R["K"][K][d] for x in s["A_B_pairs"]})
    res[K] = r


def clip(rs, lo, hi):
    return [(max(a, lo), min(b, hi)) for a, b in rs if b >= lo and a <= hi]


gap = {K: max([b - a for a, b in clip(res[K]["nobody_ranges_1.05_1.45"], 1.05, 1.45)] or [-1]) for K in ("0.1", "0.3")}
s3, s1 = res["0.3"]["at_1.000"], res["0.3"]["at_1.500"]
p1 = (s3["with_A"].count("1:1") >= 3 and "1:1" not in s3["with_B"] and
      s1["with_B"].count("1:1") >= 3 and "1:1" not in s1["with_A"])
p2 = all(g >= 0.05 - 1e-9 for g in gap.values())
p3_03 = bool(res["0.3"]["other_ratios"])
p3 = "hit" if p3_03 else ("miss" if not res["0.1"]["other_ratios"] else "neither")
p4 = not any("3:2" in res[K]["A_B_locks"] or "3:2" in res[K]["A_B_locks_up"] or "3:2" in res[K]["A_B_locks_down"]
             for K in ("0.1", "0.3"))


def edges(rs, near=1.0):
    best = min(rs, key=lambda ab: abs((ab[0] + ab[1]) / 2 - near)) if rs else None
    return best


eu, ed = edges(res["0.3"]["A_1to1_ranges_up"]), edges(res["0.3"]["A_1to1_ranges_down"])
shift = None if (eu is None or ed is None) else max(abs(eu[0] - ed[0]), abs(eu[1] - ed[1]))
p5 = None if shift is None else ("hit" if shift <= 0.005 + 1e-9 else ("miss" if shift >= 0.01 - 1e-9 else "neither"))
w = {K: (lambda e: None if e is None else e[1] - e[0])(edges(res[K]["A_1to1_ranges"])) for K in ("0.1", "0.3")}
p6 = w["0.3"] is not None and (w["0.1"] is None or w["0.3"] > w["0.1"])
score = {"P1": p1, "P2": p2, "gap_width": gap, "P3": p3, "P4": p4, "P5": p5, "edge_shift": shift,
         "edges_up": eu, "edges_down": ed, "P6": p6, "A_width": w}
json.dump({"detail": res, "score": score}, open("research/results/tuning_score.json", "w"), indent=1)
print(json.dumps(score, indent=1))
for K in ("0.0", "0.1", "0.3"):
    print(K, "A", res[K]["A_1to1_ranges"], "B", res[K]["B_1to1_ranges"], "other", res[K]["other_ratios"],
          "AB", res[K]["A_B_locks"])
