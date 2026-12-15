"""Exploratory follow-up to experiment 1 (added AFTER seeing the pre-registered result).

The pre-registered threshold rho >= 0.9 found almost no in-step windows.  Bartsch et al.
(PNAS 2012) accept a window when the spread of phase points in each band is below
2*pi*m/(n*5); on the (n/m)-scaled phase that is a spread of about 1.26 rad, i.e. rho of
roughly 0.45, much looser.  This script is NOT pre-registered:
  * a threshold-free comparison: each person's median best-rho, real vs controls;
  * the in-step fraction at thresholds 0.5, 0.6, 0.7, real vs controls;
  * the same thresholds on the circle map.
Usage: python3 research/heart_breath_explore.py <fantasia folder> <out.json>
"""

import json
import sys

import numpy as np
from scipy.stats import mannwhitneyu, wilcoxon

import heart_breath as hb

THRS = (0.5, 0.6, 0.7)


def rhos(ws):
    return np.array([w[3] for w in ws if w[1] is not None])


def main():
    folder, path = sys.argv[1], sys.argv[2]
    data = {}
    for g, names in hb.GROUPS.items():
        for name in names:
            resp, beats, age = hb.load(folder, name)
            phi = hb.resp_phase(resp)
            data[name] = (resp, beats, phi, hb.backward_mask(phi), g)
    per = {}
    for g, names in hb.GROUPS.items():
        for i, name in enumerate(names):
            resp, beats, phi, bad, _ = data[name]
            real = rhos(hb.windows(phi, beats, 0.9, bad))
            other = []
            for d in (1, 2, 3):
                j = names[(i + d) % len(names)]
                phj, badj = data[j][2], data[j][3]
                L = min(len(phi), len(phj))
                bt = beats[beats < (L - 1) / hb.FS]
                other.append(rhos(hb.windows(phj[:L], bt, 0.9, badj[:L])))
            rnd = []
            for k in range(3):
                seed = 1000 * (list(data).index(name) + 1) + k
                phr = hb.resp_phase(hb.phase_randomised(resp, seed))
                rnd.append(rhos(hb.windows(phr, beats, 0.9, hb.backward_mask(phr))))
            row = {"group": g, "median_rho": float(np.median(real)),
                   "median_rho_other": float(np.mean([np.median(o) for o in other])),
                   "median_rho_randomised": float(np.mean([np.median(r) for r in rnd]))}
            for t in THRS:
                row[f"frac_{t}"] = float(np.mean(real >= t))
                row[f"frac_{t}_other"] = float(np.mean([np.mean(o >= t) for o in other]))
                row[f"frac_{t}_randomised"] = float(np.mean([np.mean(r >= t) for r in rnd]))
            per[name] = row
            print(name, {k: round(v, 3) for k, v in row.items() if k != "group"}, flush=True)
    names = list(per)

    def cmp(a, b):
        x = np.array([per[n][a] for n in names])
        y = np.array([per[n][b] for n in names])
        d = x - y
        p = float(wilcoxon(x, y).pvalue) if np.any(d != 0) else None
        return {"median_real": float(np.median(x)), "median_control": float(np.median(y)),
                "median_diff": float(np.median(d)), "n_real_gt": int(np.sum(d > 0)),
                "n_real_lt": int(np.sum(d < 0)), "p": p}

    st = {"median_rho_vs_other": cmp("median_rho", "median_rho_other"),
          "median_rho_vs_randomised": cmp("median_rho", "median_rho_randomised")}
    for t in THRS:
        st[f"frac_{t}_vs_other"] = cmp(f"frac_{t}", f"frac_{t}_other")
        st[f"frac_{t}_vs_randomised"] = cmp(f"frac_{t}", f"frac_{t}_randomised")
        y = [per[n][f"frac_{t}"] for n in names if per[n]["group"] == "young"]
        o = [per[n][f"frac_{t}"] for n in names if per[n]["group"] == "elderly"]
        st[f"frac_{t}_young_vs_elderly"] = {"median_young": float(np.median(y)), "median_elderly": float(np.median(o)),
                                            "p_young_gt": float(mannwhitneyu(y, o, alternative="greater").pvalue)}
    st["circle_map"] = {str(t): hb.circle_map_reference(thr=t) for t in THRS}
    print(json.dumps(st, indent=1, default=float), flush=True)
    with open(path, "w") as fh:
        json.dump({"per_person": per, "stats": st}, fh, default=float)


if __name__ == "__main__":
    main()
