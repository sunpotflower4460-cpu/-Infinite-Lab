"""Experiment 1 of docs/prereg/2026-12-15-heart-breath-and-plastic-k.md.

How much of the time are heartbeat and breathing in step, in real records
(PhysioNet Fantasia, 40 people resting awake), compared with chance?

Usage:
  python3 research/heart_breath.py <folder with fantasia .hea/.dat/.ecg> <out.json>
Needs numpy, scipy, wfdb.  Deterministic (fixed seeds).
"""

import json
import math
import sys

import numpy as np
import wfdb
from scipy.signal import butter, hilbert, sosfiltfilt
from scipy.stats import mannwhitneyu, wilcoxon

FS = 250.0
WIN = 30.0
STEP = 5.0
MIN_BEATS = 20
BACK_RUN = 0.5  # seconds of continuous backward phase that spoils a window
RATIOS = [(n, 1) for n in range(2, 9)] + [(n, 2) for n in range(5, 16, 2)]
BEAT_SYMBOLS = set("NLRBAaJSVrFejnE/fQ?")
GROUPS = {"young": [f"f{s}y{i:02d}" for s in (1, 2) for i in range(1, 11)],
          "elderly": [f"f{s}o{i:02d}" for s in (1, 2) for i in range(1, 11)]}


def load(folder, name):
    rec = wfdb.rdrecord(f"{folder}/{name}")
    resp = rec.p_signal[:, rec.sig_name.index("RESP")].astype(float)
    ann = wfdb.rdann(f"{folder}/{name}", "ecg")
    beats = np.array([s for s, sym in zip(ann.sample, ann.symbol) if sym in BEAT_SYMBOLS]) / FS
    age = None
    for c in rec.comments:
        if "Age" in c:
            age = int(c.split("Age:")[1].split()[0])
    return resp, beats, age


def resp_phase(resp, band=(0.05, 1.0)):
    x = resp - np.nanmean(resp)
    x = np.nan_to_num(x)
    sos = butter(4, band, btype="band", fs=FS, output="sos")
    y = sosfiltfilt(sos, x)
    return np.unwrap(np.angle(hilbert(y)))


def backward_mask(phi):
    """Per-sample flag: inside a run of >= BACK_RUN s where the phase goes backward."""
    neg = np.diff(phi, prepend=phi[0]) < 0
    bad = np.zeros_like(neg)
    n = int(BACK_RUN * FS)
    i = 0
    while i < len(neg):
        if neg[i]:
            j = i
            while j < len(neg) and neg[j]:
                j += 1
            if j - i >= n:
                bad[i:j] = True
            i = j
        else:
            i += 1
    return bad


def windows(phi, beats, thr=0.9, bad=None):
    """Return list of (start, synced, best ratio, rho) for 30 s windows every 5 s."""
    T = len(phi) / FS
    t_idx = np.clip(np.round(beats * FS).astype(int), 0, len(phi) - 1)
    ph_at = phi[t_idx]
    bad_cum = np.concatenate([[0], np.cumsum(bad)]) if bad is not None else None
    out = []
    t0 = 0.0
    while t0 + WIN <= T:
        a, b = np.searchsorted(beats, t0), np.searchsorted(beats, t0 + WIN)
        s0, s1 = int(t0 * FS), int((t0 + WIN) * FS)
        if b - a < MIN_BEATS or (bad_cum is not None and bad_cum[s1] - bad_cum[s0] > 0):
            out.append((t0, None, None, None))
        else:
            p = ph_at[a:b]
            best, best_r = 0.0, None
            for n, m in RATIOS:
                r = abs(np.mean(np.exp(1j * (n / m) * p)))
                if r > best:
                    best, best_r = r, f"{n}:{m}"
            out.append((t0, bool(best >= thr), best_r, float(best)))
        t0 += STEP
    return out


def summarise(ws):
    valid = [w for w in ws if w[1] is not None]
    if not valid:
        return {"valid": 0}
    frac = sum(w[1] for w in valid) / len(valid)
    runs, cur, prev_t = [], 0, None
    for t0, s, _, _ in ws:
        if s:
            cur = cur + 1 if (prev_t is not None and abs(t0 - prev_t - STEP) < 1e-9 and cur > 0) else 1
        else:
            if cur:
                runs.append(cur)
            cur = 0
        prev_t = t0
    if cur:
        runs.append(cur)
    durs = [WIN + STEP * (L - 1) for L in runs]
    ratios = {}
    for w in valid:
        if w[1]:
            ratios[w[2]] = ratios.get(w[2], 0) + 1
    return {"valid": len(valid), "frac": frac, "episodes": durs,
            "ratio_top": max(ratios, key=ratios.get) if ratios else None}


def phase_randomised(resp, seed):
    rng = np.random.default_rng(seed)
    x = np.nan_to_num(resp - np.nanmean(resp))
    X = np.fft.rfft(x)
    ph = rng.uniform(0, 2 * np.pi, len(X))
    ph[0] = 0.0
    if len(x) % 2 == 0:
        ph[-1] = 0.0
    return np.fft.irfft(np.abs(X) * np.exp(1j * ph), n=len(x))


def analyse(folder, thr=0.9, band=(0.05, 1.0), surrogates=True):
    data = {}
    for g, names in GROUPS.items():
        for name in names:
            resp, beats, age = load(folder, name)
            phi = resp_phase(resp, band)
            data[name] = (resp, beats, age, phi, backward_mask(phi), g)
    res = {}
    for g, names in GROUPS.items():
        for i, name in enumerate(names):
            resp, beats, age, phi, bad, _ = data[name]
            hr = 60.0 * (len(beats) - 1) / (beats[-1] - beats[0])
            br = 60.0 * (phi[-1] - phi[0]) / (2 * np.pi) / (len(phi) / FS)
            s = summarise(windows(phi, beats, thr, bad))
            row = {"group": g, "age": age, "hr": hr, "br": br, **s}
            if surrogates:
                other = []
                for d in (1, 2, 3):
                    j = names[(i + d) % len(names)]
                    phj, badj = data[j][3], data[j][4]
                    L = min(len(phi), len(phj))
                    bt = beats[beats < (L - 1) / FS]
                    other.append(summarise(windows(phj[:L], bt, thr, badj[:L]))["frac"])
                rnd = []
                for k in range(3):
                    seed = 1000 * (list(data).index(name) + 1) + k
                    phr = resp_phase(phase_randomised(resp, seed), band)
                    rnd.append(summarise(windows(phr, beats, thr, backward_mask(phr)))["frac"])
                row["other_breath"] = other
                row["randomised"] = rnd
            res[name] = row
    return res


def stats(res):
    names = list(res)
    real = np.array([res[n]["frac"] for n in names])
    out = {"median_real": float(np.median(real)),
           "q1_q3_real": [float(np.percentile(real, 25)), float(np.percentile(real, 75))]}
    if "other_breath" in res[names[0]]:
        oth = np.array([np.mean(res[n]["other_breath"]) for n in names])
        rnd = np.array([np.mean(res[n]["randomised"]) for n in names])
        out.update({
            "median_other": float(np.median(oth)), "median_randomised": float(np.median(rnd)),
            "median_diff_other": float(np.median(real - oth)),
            "p_real_vs_other": float(wilcoxon(real, oth).pvalue),
            "median_diff_randomised": float(np.median(real - rnd)),
            "p_real_vs_randomised": float(wilcoxon(real, rnd).pvalue),
        })
    eps = [d for n in names for d in res[n]["episodes"]]
    out["n_episodes"] = len(eps)
    out["median_episode_s"] = float(np.median(eps)) if eps else None
    y = [res[n]["frac"] for n in names if res[n]["group"] == "young"]
    o = [res[n]["frac"] for n in names if res[n]["group"] == "elderly"]
    out["median_young"], out["median_elderly"] = float(np.median(y)), float(np.median(o))
    out["p_young_gt_elderly"] = float(mannwhitneyu(y, o, alternative="greater").pvalue)
    return out


def circle_map_reference(Ks=(0.0, 0.5, 0.8, 0.85, 0.88, 0.95), laps=3000, thr=0.9):
    """Same detector on the sine circle map (ratio pi, no noise).

    The slow rhythm ('breath') is lapped `laps` times; the fast phase at slow lap n is
    6*pi*n + theta_n (theta = map variable).  Beats are where the fast phase crosses
    multiples of 2*pi; the slow phase at a beat is found by linear interpolation
    between slow laps (a choice).  Windows hold 35 beats, moved by 6 beats.
    """
    out = {}
    D = math.pi - 3.0
    for K in Ks:
        th, fast = 0.0, [0.0]
        for n in range(laps):
            th = th + 2 * math.pi * D - K * math.sin(th)
            fast.append(6 * math.pi * (n + 1) + th)
        fast = np.array(fast)
        slow = 2 * np.pi * np.arange(laps + 1)
        k_beats = np.arange(math.ceil(fast[0] / (2 * np.pi)), math.floor(fast[-1] / (2 * np.pi)) + 1) * 2 * np.pi
        ph = np.interp(k_beats, fast, slow)
        n_sync = n_all = 0
        for a in range(0, len(ph) - 35, 6):
            p = ph[a:a + 35]
            best = max(abs(np.mean(np.exp(1j * (n / m) * p))) for n, m in RATIOS)
            n_all += 1
            n_sync += best >= thr
        out[str(K)] = n_sync / n_all
    return out


def main():
    folder, path = sys.argv[1], sys.argv[2]
    res = analyse(folder)
    out = {"per_person": res, "stats": stats(res), "circle_map": circle_map_reference()}
    print(json.dumps(out["stats"], indent=1), flush=True)
    print("circle map", out["circle_map"], flush=True)
    sens = {}
    for name, kw in (("thr0.85", {"thr": 0.85}), ("thr0.95", {"thr": 0.95}), ("band0.1-0.7", {"band": (0.1, 0.7)})):
        r = analyse(folder, **kw)
        sens[name] = stats(r)
        print(name, json.dumps(sens[name]), flush=True)
    out["sensitivity"] = sens
    with open(path, "w") as fh:
        json.dump(out, fh, default=lambda o: o.item() if hasattr(o, "item") else str(o))


if __name__ == "__main__":
    main()
