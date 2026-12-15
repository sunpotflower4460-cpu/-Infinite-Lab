"""Post-hoc look at T4's real data (written after the registered prediction 4 missed; exploratory).

Does the breathing rate show up in the heart-rate shadow at all, when the slow (< 0.15 /s) waves are
left out?  For each person: the strongest heart-rate peak between 0.15 and 0.5 per second, compared
with the breathing rate, and the share of 0.03-0.5 power that lies below 0.15.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.signal import welch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import heart_breath as hb  # noqa: E402


def main(folder):
    out = []
    for group, names in hb.GROUPS.items():
        for name in names:
            resp, beats, age = hb.load(folder, name)
            phi = hb.resp_phase(resp)
            i0, i1 = int(600 * hb.FS), int(2400 * hb.FS)
            f_breath = (phi[i1] - phi[i0]) / (2 * np.pi * 1800.0)
            b = beats[(beats >= 590) & (beats <= 2410)]
            rr = np.diff(b)
            ok = (rr > 0.3) & (rr < 2.0)
            t = 600 + np.arange(int(1800 * 4)) / 4.0
            h = np.interp(t, b[1:][ok], 1.0 / rr[ok])
            fr, s = welch(h - h.mean(), fs=4.0, nperseg=1024)
            hf = (fr >= 0.15) & (fr <= 0.5)
            i = np.nonzero(hf)[0][np.argmax(s[hf])]
            wide = (fr >= 0.03) & (fr <= 0.5)
            slow = (fr >= 0.03) & (fr < 0.15)
            out.append({"id": name, "group": group, "f_breath": round(float(f_breath), 4),
                        "f_peak_hf": round(float(fr[i]), 4), "match_hf": bool(abs(fr[i] - f_breath) <= 0.02),
                        "slow_share": round(float(s[slow].sum() / s[wide].sum()), 3)})
    Path("research/results/shadow_explore.json").write_text(json.dumps(out, indent=1))
    young = [x for x in out if x["group"] == "young"]
    old = [x for x in out if x["group"] == "elderly"]
    print("breath in 0.15-0.5 band matches:", sum(x["match_hf"] for x in out), "/", len(out),
          "(young", sum(x["match_hf"] for x in young), ", elderly", sum(x["match_hf"] for x in old), ")")
    print("breath rate inside 0.15-0.5:", sum(0.15 <= x["f_breath"] <= 0.5 for x in out))
    print("median slow share", np.median([x["slow_share"] for x in out]))


if __name__ == "__main__":
    main(sys.argv[1])
