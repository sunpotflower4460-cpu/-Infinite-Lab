"""Score T5's registered predictions (written after the run; implements the registered text)."""
import json

import numpy as np

r = json.load(open("research/results/shapes.json"))
out = {"P1": {}, "P2": {}, "P3": {}, "P4": []}
for dim, d in (("3d", 3), ("2d", 2)):
    a = r["A"][dim]
    lo, hi, eden_min = ((2.2, 2.8, 2.85) if d == 3 else (1.55, 1.85, 1.9))
    out["P1"][dim] = {"dla": a["dla"], "eden": a["eden"],
                      "hit": all(lo <= x <= hi for x in a["dla"]) and all(x >= eden_min for x in a["eden"]),
                      "miss": any(x >= d - 0.15 for x in a["dla"])}
    w = r["B"][dim]["wave"]
    m = float(np.mean(w["ratios"]))
    out["P2"][dim] = {"rings": len(w["rings"]), "mean_ratio": m, "hit": 0.95 <= m <= 1.05}
    out["P4"].append((f"{dim} wave", m, "wave" if m <= 1.05 else "diffusion", "wave"))
    for k, v in r["B"][dim]["liesegang"].items():
        n = len(v["rings"])
        if n < 4:
            out["P3"][f"{dim} {k}"] = {"rings": n, "verdict": "not testable"}
            continue
        s = np.diff(v["rings"])
        inc = float(np.mean(s[1:] > s[:-1]))
        m = float(np.mean(v["ratios"]))
        out["P3"][f"{dim} {k}"] = {"rings": n, "mean_ratio": m, "frac_increasing": inc,
                                   "verdict": "hit" if (m >= 1.05 and inc >= 0.8) else ("miss" if m < 1.05 else "neither")}
        out["P4"].append((f"{dim} {k}", m, "wave" if m <= 1.05 else "diffusion", "diffusion"))
out["P4_all_correct"] = all(g == t for _, _, g, t in out["P4"])
json.dump(out, open("research/results/shapes_score.json", "w"), indent=1)
print(json.dumps(out, indent=1))
