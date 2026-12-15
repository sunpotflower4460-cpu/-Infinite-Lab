"""Experiment 3 (docs/prereg/2026-12-15b-heart-torus-where.md).

Where does the heart-breath torus sit on the sync lever?  Breath is the slow arm, the
heartbeat the fast arm.  At each breath start b_j we read the heart phase
theta_j = phi_h(b_j) and fit the per-breath strobe map
    Delta_j = A + B sin(theta_j) + C cos(theta_j) + e_j
K = sqrt(B^2 + C^2), nu = A / 2pi, threshold d = 2pi |nu - round(nu)|, sigma = std(e).

Usage: python3 research/heart_torus.py <fantasia folder> <out.json>
"""

import json
import sys

import numpy as np
from scipy.stats import mannwhitneyu, spearmanr, wilcoxon

import heart_breath as hb

WIN = 7
GAMMA = 0.8
TWO_PI = 2.0 * np.pi


def breath_starts(phi):
    """Times where the (running-max) breath phase crosses 2*pi*j."""
    t = np.arange(len(phi)) / hb.FS
    mono = np.maximum.accumulate(phi)
    levels = np.arange(np.ceil(mono[0] / TWO_PI), np.floor(mono[-1] / TWO_PI) + 1) * TWO_PI
    # np.interp needs strictly increasing xp: drop flat stretches of the running max
    keep = np.concatenate([[True], np.diff(mono) > 0])
    return np.interp(levels, mono[keep], t[keep])


def strobe(beats, starts):
    """Heart phase at each breath start (unwrapped)."""
    s = starts[(starts > beats[0]) & (starts < beats[-1])]
    return np.interp(s, beats, TWO_PI * np.arange(len(beats))), s


def fit(theta):
    th = np.mod(theta[:-1], TWO_PI)
    y = np.diff(theta)
    X = np.column_stack([np.ones_like(th), np.sin(th), np.cos(th)])
    coef, *_ = np.linalg.lstsq(X, y, rcond=None)
    A, B, C = coef
    e = y - X @ coef
    nu = A / TWO_PI
    d = TWO_PI * abs(nu - round(nu))
    K = float(np.hypot(B, C))
    return {"A": float(A), "B": float(B), "C": float(C), "K": K, "nu": float(nu), "d": float(d),
            "sigma": float(np.std(e)), "n": int(len(y)), "resid": e}


def sync_frac(theta):
    z = np.exp(1j * np.asarray(theta))
    if len(z) < WIN:
        return 0.0
    c = np.concatenate([[0], np.cumsum(z)])
    g = np.abs(c[WIN:] - c[:-WIN]) / WIN
    return float(np.mean(g >= GAMMA))


def run_map(theta0, A, B, C, noise):
    th = np.empty(len(noise) + 1)
    th[0] = theta0
    for j, e in enumerate(noise):
        th[j + 1] = th[j] + A + B * np.sin(th[j]) + C * np.cos(th[j]) + e
    return th


def analyse(folder, band=(0.05, 1.0), controls=True):
    data = {}
    for g, names in hb.GROUPS.items():
        for name in names:
            resp, beats, age = hb.load(folder, name)
            phi = hb.resp_phase(resp, band)
            data[name] = (beats, breath_starts(phi), age, g)
    per = {}
    for g, names in hb.GROUPS.items():
        for i, name in enumerate(names):
            beats, starts, age, _ = data[name]
            theta, s = strobe(beats, starts)
            f = fit(theta)
            row = {k: v for k, v in f.items() if k != "resid"}
            row.update({"group": g, "age": age, "K_over_d": f["K"] / f["d"] if f["d"] > 0 else None,
                        "sigma_over_K": f["sigma"] / f["K"] if f["K"] > 0 else None,
                        "frac": sync_frac(theta)})
            if controls:
                row["K_other"] = []
                for dd in (1, 2, 3):
                    j = names[(i + dd) % len(names)]
                    th_o, _ = strobe(beats, data[j][1])
                    row["K_other"].append(fit(th_o)["K"])
                off = run_map(theta[0], f["A"], 0.0, 0.0, f["resid"])
                row["frac_coupling_off"] = sync_frac(off)
                # With B and C put back, the same residuals give the real theta in exact arithmetic;
                # in floating point the map can amplify rounding over ~1000 breaths, so the real
                # theta itself (not a re-run) is used as the coupled case.
                sims = []
                for seed in range(10):
                    rng = np.random.default_rng(10_000 + 100 * list(data).index(name) + seed)
                    sims.append(sync_frac(run_map(theta[0], f["A"], f["B"], f["C"], rng.normal(0, f["sigma"], f["n"]))))
                row["frac_white"] = float(np.mean(sims))
                half = s < (s[0] + s[-1]) / 2
                row["K_half"] = [fit(theta[half])["K"], fit(theta[~half])["K"]]
            per[name] = row
            print(name, {k: (round(v, 3) if isinstance(v, float) else v) for k, v in row.items()
                         if k in ("K", "nu", "d", "sigma", "K_over_d", "frac", "frac_coupling_off", "frac_white")}, flush=True)
    return per


def stats(per, controls=True):
    n = list(per)
    K = np.array([per[x]["K"] for x in n])
    kd = np.array([per[x]["K_over_d"] for x in n])
    sk = np.array([per[x]["sigma_over_K"] for x in n])
    sg = np.array([per[x]["sigma"] for x in n])
    out = {"median_K": float(np.median(K)), "median_d": float(np.median([per[x]["d"] for x in n])),
           "median_K_over_d": float(np.median(kd)), "n_K_over_d_ge_1": int(np.sum(kd >= 1)),
           "median_sigma_over_K": float(np.median(sk)), "median_sigma": float(np.median(sg)),
           "median_frac": float(np.median([per[x]["frac"] for x in n]))}
    if controls:
        Ko = np.array([np.mean(per[x]["K_other"]) for x in n])
        out.update({"median_K_other": float(np.median(Ko)), "median_K_minus_other": float(np.median(K - Ko)),
                    "n_K_gt_other": int(np.sum(K > Ko)), "p_K_vs_other": float(wilcoxon(K, Ko).pvalue)})
        fr = np.array([per[x]["frac"] for x in n])
        off = np.array([per[x]["frac_coupling_off"] for x in n])
        wh = np.array([per[x]["frac_white"] for x in n])
        out.update({"median_frac_coupling_off": float(np.median(off)), "n_off_lower": int(np.sum(off < fr)),
                    "n_off_higher": int(np.sum(off > fr)),
                    "p_off": float(wilcoxon(fr, off).pvalue) if np.any(fr != off) else None,
                    "median_frac_white": float(np.median(wh)),
                    "spearman_white_vs_real": float(spearmanr(fr, wh).statistic)})
        h1 = [per[x]["K_half"][0] for x in n]
        h2 = [per[x]["K_half"][1] for x in n]
        out["spearman_K_halves"] = float(spearmanr(h1, h2).statistic)
    y = [per[x]["K"] for x in n if per[x]["group"] == "young"]
    o = [per[x]["K"] for x in n if per[x]["group"] == "elderly"]
    out.update({"median_K_young": float(np.median(y)), "median_K_elderly": float(np.median(o)),
                "p_K_young_gt": float(mannwhitneyu(y, o, alternative="greater").pvalue)})
    return out


def main():
    folder, path = sys.argv[1], sys.argv[2]
    per = analyse(folder)
    st = stats(per)
    print(json.dumps(st, indent=1), flush=True)
    per2 = analyse(folder, band=(0.1, 0.7), controls=False)
    st2 = stats(per2, controls=False)
    print("band 0.1-0.7", json.dumps(st2), flush=True)
    with open(path, "w") as fh:
        json.dump({"per_person": per, "stats": st, "band_0.1_0.7": {"stats": st2, "per_person": per2}}, fh)


if __name__ == "__main__":
    main()
