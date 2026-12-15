"""T4 of docs/NEXT_IDEAS.md, registered in docs/prereg/2026-12-15d-shadow.md.

Guess the hidden world from its shadow.

Hidden world: k fast rhythms (k in {2, 3, 4}), rates f_i in [40, 52] per second, amplitudes in [0.5, 1],
random phases, plus a little white noise.  x(t) = sum_i a_i cos(2 pi f_i t + phi_i) + noise.
Shadow (what comes down, like an AM radio's detector): y = lowpass(x^2) below 15 per second, sampled at
40 per second for 2000 s.  The square makes sums and differences; the low-pass keeps only differences.

Analyser (fixed before any trial, sees only y):
  1. Hann-windowed spectrum of y - mean(y); peaks = local maxima above 20 x the median level and above 2 %
     of the largest peak, between 0.05 and 15 per second; refined by parabolic interpolation.
  2. Dimension of the shadow torus: go through the peaks from strongest to weakest; a peak that equals
     sum c_b f_b over the basis found so far (integer |c_b| <= 2, within 3 bins) is explained, otherwise it
     joins the basis.  d = size of the basis.
Truth after the trial: differences f_i - f_j, i.e. a torus of dimension k - 1.

Blind: the trials' hidden parameters come from a seed drawn from the operating system at run time; the
analyser runs on every shadow first, and only then are the hidden parameters opened and compared.

Real data (after the blind trials): the heart-rate series of the 40 Fantasia people (beat-to-beat rate,
resampled at 4 per second, 1800 s from t = 600 s), and their breathing rate from the respiration signal.

    python3 research/shadow.py <folder with fantasia files>   ->  research/results/shadow.json
"""

import json
import os
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt, welch

FS_FAST, FS_LOW, DUR, CUT = 400.0, 40.0, 2000.0, 15.0
N_TRIALS, TOL_BINS, CMAX = 12, 3, 2


def make_world(rng):
    k = int(rng.integers(2, 5))
    return {"k": k, "f": np.sort(rng.uniform(40, 52, k)).tolist(), "a": rng.uniform(0.5, 1.0, k).tolist(),
            "phi": rng.uniform(0, 2 * np.pi, k).tolist(), "noise_seed": int(rng.integers(1 << 31))}


def shadow(world, shift=0.0):
    t = np.arange(int(DUR * FS_FAST)) / FS_FAST
    x = np.zeros_like(t)
    for f, a, p in zip(world["f"], world["a"], world["phi"]):
        x += a * np.cos(2 * np.pi * (f + shift) * t + p)
    x += 0.05 * np.random.default_rng(world["noise_seed"]).standard_normal(t.size)
    sos = butter(8, CUT, fs=FS_FAST, output="sos")
    y = sosfiltfilt(sos, x * x)
    return y[:: int(FS_FAST / FS_LOW)]


def peaks(y, fs, fmin=0.05, fmax=15.0):
    y = (y - y.mean()) * np.hanning(y.size)
    s = np.abs(np.fft.rfft(y)) ** 2
    fr = np.fft.rfftfreq(y.size, 1 / fs)
    band = (fr >= fmin) & (fr <= fmax)
    floor = np.median(s[band])
    out = []
    idx = np.nonzero(band)[0]
    for i in idx[1:-1]:
        if s[i] > s[i - 1] and s[i] >= s[i + 1] and s[i] > 20 * floor:
            a, b, c = np.log(s[i - 1]), np.log(s[i]), np.log(s[i + 1])
            dlt = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0.0
            out.append((float(fr[i] + dlt * (fr[1] - fr[0])), float(s[i])))
    if not out:
        return [], fr[1] - fr[0]
    top = max(p for _, p in out)
    out = [(f, p) for f, p in out if p >= 0.02 * top]
    return sorted(out, key=lambda q: -q[1]), fr[1] - fr[0]


def combos(basis):
    import itertools
    for cs in itertools.product(range(-CMAX, CMAX + 1), repeat=len(basis)):
        if any(cs):
            yield sum(c * b for c, b in zip(cs, basis))


def dimension(pk, df):
    basis = []
    for f, _ in pk:
        if basis and any(abs(abs(v) - f) <= TOL_BINS * df for v in combos(basis)):
            continue
        basis.append(f)
    return basis


def blind_trials():
    seed = int.from_bytes(os.urandom(8), "little")
    rng = np.random.default_rng(seed)
    worlds = [make_world(rng) for _ in range(N_TRIALS)]
    guesses = []
    for w in worlds:                      # analyser first, on the shadow only
        pk, df = peaks(shadow(w), FS_LOW)
        guesses.append({"peaks": [round(f, 5) for f, _ in pk], "basis": [round(b, 5) for b in dimension(pk, df)],
                        "df": df})
    trials = []
    for w, g in zip(worlds, guesses):     # then open the hidden world
        diffs = sorted(abs(a - b) for i, a in enumerate(w["f"]) for b in w["f"][i + 1:])
        found = sum(any(abs(d - p) <= TOL_BINS * g["df"] for p in g["peaks"]) for d in diffs)
        trials.append({"hidden": w, "guess": g, "d_guess": len(g["basis"]), "d_true": w["k"] - 1,
                       "diffs": diffs, "diffs_found": found})
    # common shift: the same world with every fast rate moved by +5 gives the same peak list
    w = worlds[0]
    p0, df = peaks(shadow(w), FS_LOW)
    p1, _ = peaks(shadow(w, shift=5.0), FS_LOW)
    same = len(p0) == len(p1) and all(abs(a[0] - b[0]) <= df for a, b in zip(sorted(p0), sorted(p1)))
    return {"seed": seed, "trials": trials, "shift_check": {"same_peaks": bool(same),
            "peaks": [round(f, 5) for f, _ in p0], "peaks_shifted": [round(f, 5) for f, _ in p1]}}


def real(folder):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import heart_breath as hb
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
            tm, hr = b[1:][ok], 1.0 / rr[ok]
            t = 600 + np.arange(int(1800 * 4)) / 4.0
            h = np.interp(t, tm, hr)
            fr, s = welch(h - h.mean(), fs=4.0, nperseg=1024)
            band = (fr >= 0.05) & (fr <= 0.5)
            i = np.nonzero(band)[0][np.argmax(s[band])]
            near = band & (np.abs(fr - fr[i]) <= 0.01)
            wide = (fr >= 0.03) & (fr <= 0.5)
            out.append({"id": name, "group": group, "age": age, "f_breath": round(float(f_breath), 4),
                        "f_peak": round(float(fr[i]), 4), "match": bool(abs(fr[i] - f_breath) <= 0.02),
                        "concentration": round(float(s[near].sum() / s[wide].sum()), 3)})
    return out


def main():
    res = {"blind": blind_trials()}
    if len(sys.argv) > 1:
        res["real"] = real(sys.argv[1])
    Path("research/results").mkdir(parents=True, exist_ok=True)
    Path("research/results/shadow.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    b = res["blind"]
    print("d correct", sum(t["d_guess"] == t["d_true"] for t in b["trials"]), "/", len(b["trials"]))
    print("all diffs found", sum(t["diffs_found"] == len(t["diffs"]) for t in b["trials"]))
    print("shift check", b["shift_check"]["same_peaks"])
    if "real" in res:
        r = res["real"]
        print("breath match", sum(x["match"] for x in r), "/", len(r),
              "median concentration", np.median([x["concentration"] for x in r]))


if __name__ == "__main__":
    main()
