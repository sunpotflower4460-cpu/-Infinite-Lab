"""Figure for T3 (after the run). python3 research/tuning_figure.py OUT.png"""
import json
import sys

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
plt.rcParams["font.family"] = "IPAGothic"

R = json.load(open("research/results/tuning.json"))
k = np.array(R["knobs"])
fig, axes = plt.subplots(1, 2, figsize=(13, 5), dpi=110, gridspec_kw={"width_ratios": [1.5, 1]})
ax = axes[0]
for K, col in (("0.0", "#bbbbbb"), ("0.3", "#222222")):
    om = np.array([s["omega_knob"] for s in R["K"][K]["independent"]])
    ax.plot(k, om - k, color=col, lw=1.4 if K == "0.3" else 1, label=f"K = {K}（つながり{'なし' if K == '0.0' else 'あり'}）")
ind = R["K"]["0.3"]["independent"]
for i, s in enumerate(ind):
    y = s["omega_knob"] - k[i]
    if s["with_A"].count("1:1") >= 3:
        ax.scatter(k[i], y, color="#c8962e", s=14, zorder=3)
    elif s["with_B"].count("1:1") >= 3:
        ax.scatter(k[i], y, color="#3d63d8", s=14, zorder=3)
    elif any(x != "1:1" for x in s["with_A"] + s["with_B"]):
        ax.scatter(k[i], y, color="#00a888", s=14, zorder=3)
ax.scatter([], [], color="#c8962e", label="局 A（1.0）と 1:1 で揃う")
ax.scatter([], [], color="#3d63d8", label="局 B（1.5）と 1:1 で揃う")
ax.scatter([], [], color="#00a888", label="1:1 以外の比（2:1、1:2、3:2）で揃う")
ax.axhline(0, color="#999", lw=0.6)
ax.set_xlabel("つまみの自分の速さ w"); ax.set_ylabel("実際の速さ − 自分の速さ（引っぱられた分）")
ax.set_title("ラジオのつまみ：合わせた局にだけ引き込まれる（K = 0.3）", fontsize=11)
ax.legend(fontsize=8, frameon=False, loc="upper center", bbox_to_anchor=(0.5, -0.14), ncol=3)
ax = axes[1]
for row, n in enumerate(("independent", "up", "down")):
    xs = [k[i] for i, s in enumerate(R["K"]["0.3"][n]) if s["A_B_pairs"].count("3:2") >= 12]
    ax.scatter(xs, [row] * len(xs), marker="|", s=200, color="#7a3fb0")
ax.set_yticks([0, 1, 2], ["毎回 0 から", "つまみを上げながら", "つまみを下げながら"])
ax.set_xlim(0.7, 2.3); ax.set_ylim(-0.6, 2.6)
ax.set_xlabel("つまみの自分の速さ w")
ax.set_title("局 A と局 B が 3:2（和音）で丸ごと揃った所（K = 0.3）", fontsize=11)
fig.tight_layout()
fig.savefig(sys.argv[1], bbox_inches="tight")
