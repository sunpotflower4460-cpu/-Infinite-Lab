"""Export the data the room's section 11 shows (PhysioNet Fantasia, ODC-By 1.0).

Three example records, 10 minutes each: beat times and breath starts (s, from the
start of the stretch, rounded to 1 ms), plus the 40-person fits from heart_torus.json.
Usage: python3 research/export_heart_torus.py <fantasia folder> <heart_torus.json> <out.json>
"""

import json
import sys

import numpy as np

import heart_breath as hb
import heart_torus as ht

EXAMPLES = [  # (record, how the 10-minute stretch is chosen, label)
    ("f2y03", "best", "28 歳（40 人でいちばん揃った人）"),
    ("f2y01", 1800.0, "23 歳（揃い方が真ん中くらいの人）"),
    ("f2o02", "best", "75 歳（高齢の人でいちばん揃った人）"),
]
SPAN = 600.0


def main():
    folder, fits_path, out = sys.argv[1:4]
    fits = json.load(open(fits_path))["per_person"]
    ex = []
    for name, how, label in EXAMPLES:
        resp, beats, age = hb.load(folder, name)
        starts = ht.breath_starts(hb.resp_phase(resp))
        theta, s = ht.strobe(beats, starts)
        if how == "best":
            z = np.exp(1j * theta)
            c = np.concatenate([[0], np.cumsum(z)])
            ok = (np.abs(c[ht.WIN:] - c[:-ht.WIN]) / ht.WIN) >= ht.GAMMA
            best, t0 = -1, 0.0
            for a in np.arange(0, s[-1] - SPAN, 30.0):
                m = (s[: len(ok)] >= a) & (s[: len(ok)] < a + SPAN)
                if ok[m].sum() > best:
                    best, t0 = int(ok[m].sum()), float(a)
        else:
            t0 = float(how)
        # round first, so the check values are those of the exported numbers
        b = np.round(beats[(beats >= t0) & (beats < t0 + SPAN)] - t0, 3)
        r = np.round(starts[(starts >= t0) & (starts < t0 + SPAN)] - t0, 3)
        th, _ = ht.strobe(b, r)
        f = ht.fit(th)
        ex.append({"id": name, "label": label, "start": t0,
                   "beats": [round(float(x), 3) for x in b], "breaths": [round(float(x), 3) for x in r],
                   "check": {k: f[k] for k in ("A", "B", "C", "K", "nu", "d", "sigma", "n")} | {"frac": ht.sync_frac(th)},
                   "whole": {k: fits[name][k] for k in ("K", "nu", "d", "sigma", "frac")}})
        print(name, t0, len(b), len(r), ex[-1]["check"]["K"], ex[-1]["check"]["frac"])
    people = [{"id": k, "group": v["group"], "age": v["age"], "K": round(v["K"], 4), "d": round(v["d"], 4),
               "sigma": round(v["sigma"], 3), "frac": round(v["frac"], 4),
               "K_other": round(float(np.mean(v["K_other"])), 4)} for k, v in fits.items()]
    json.dump({"source": "PhysioNet Fantasia Database v1.0.0, doi:10.13026/C2RG61, ODC-By 1.0",
               "examples": ex, "people": people}, open(out, "w"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
