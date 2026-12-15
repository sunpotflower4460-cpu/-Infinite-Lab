"""Figure for T5 (after the run): redraws seed 1 of 2D DLA and Eden and the 2D rings, same code and seeds.
python3 research/shapes_figure.py OUT.png"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
plt.rcParams["font.family"] = "IPAGothic"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import shapes  # noqa: E402

res = json.load(open("research/results/shapes.json"))
rg_d, P_d = shapes.dla(2, 6000, 1, return_points=True)
rg_e, P_e = shapes.eden(2, 6000, 1, return_points=True)
assert abs(shapes.dimension(rg_d) - res["A"]["2d"]["dla"][0]) < 1e-9
w, rw, uw = shapes.wave(2, return_field=True)
lz, rl, dl = shapes.liesegang(2, 30.0, 0.3, return_field=True)
assert w["rings"] == res["B"]["2d"]["wave"]["rings"] and lz["rings"] == res["B"]["2d"]["liesegang"]["a0=30.0,cs=0.3"]["rings"]

fig = plt.figure(figsize=(13, 8.5), dpi=110)
gs = fig.add_gridspec(2, 3, hspace=0.35)
ax = fig.add_subplot(gs[0, 0])
ax.scatter(P_d[:, 0], P_d[:, 1], s=0.6, color="#2c7a4b")
ax.set_aspect("equal"); ax.axis("off")
ax.set_title(f"光なし・ふらふら歩いてくっつく（DLA）\nD = {res['A']['2d']['dla'][0]:.2f}（2D）", fontsize=10)
ax = fig.add_subplot(gs[0, 1])
ax.scatter(P_e[:, 0], P_e[:, 1], s=0.6, color="#8a8a8a")
ax.set_aspect("equal"); ax.axis("off")
ax.set_title(f"対照：まわりをランダムに埋める（Eden）\nD = {res['A']['2d']['eden'][0]:.2f}（2D）", fontsize=10)
ax = fig.add_subplot(gs[0, 2])
for dim, col in (("3d", "#2c7a4b"), ("2d", "#7fbf95")):
    ax.scatter([dim] * 3, res["A"][dim]["dla"], color=col, s=30)
    ax.scatter([dim + " "] * 3, res["A"][dim]["eden"], color="#8a8a8a", s=30)
ax.axhline(3, color="#ccc", lw=0.8, ls=":"); ax.axhline(2, color="#ccc", lw=0.8, ls=":")
ax.set_ylabel("広がり方の次元 D"); ax.set_title("緑：DLA（木）　灰：Eden（塊）\n点線：空間の次元", fontsize=10)
ax = fig.add_subplot(gs[1, 0:2])
m = rw < 120
ax.plot(rw[m], uw[m] / np.abs(uw[m]).max(), color="#3d63d8", lw=1, label="波（光と同じ式）")
m2 = rl < 300
ax.plot(rl[m2], dl[m2] / dl.max() - 2.4, color="#c8962e", lw=1, label="拡散と沈殿（試験管の化学）")
for x in w["rings"]:
    if x < 120:
        ax.plot([x], [1.08], marker="v", color="#3d63d8", ms=4)
for x in lz["rings"]:
    ax.plot([x], [-1.3], marker="v", color="#c8962e", ms=4)
ax.set_yticks([]); ax.set_xlabel("中心からの距離 r（2D）")
ax.legend(fontsize=9, frameon=False, loc="upper right")
ax.set_title("中心から広がる輪：波は等間隔、拡散はだんだん広がる", fontsize=10)
ax = fig.add_subplot(gs[1, 2])
for dim, mk in (("3d", "o"), ("2d", "s")):
    rs = np.mean(res["B"][dim]["wave"]["ratios"])
    ax.scatter(rs, 0, color="#3d63d8", marker=mk, s=50)
    for k, v in res["B"][dim]["liesegang"].items():
        if len(v["rings"]) >= 4:
            ax.scatter(np.mean(v["ratios"]), 1, color="#c8962e", marker=mk, s=50)
ax.axvline(1.05, color="#999", lw=1, ls="--")
ax.set_yticks([0, 1], ["波", "拡散と沈殿"]); ax.set_ylim(-0.6, 1.6)
ax.set_xlabel("となり合う間隔の比の平均（○ 3D、□ 2D）")
ax.set_title("指紋：1.05 の線で全部分けられた", fontsize=10)
fig.suptitle("T5　光がなくても、木の形も輪も出る", fontsize=12)
fig.savefig(sys.argv[1], bbox_inches="tight")
