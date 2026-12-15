"""T5 of docs/NEXT_IDEAS.md, registered in docs/prereg/2026-12-15e-shapes.md.

Do tree shapes and onion rings need light?  3D first, then 2D.

A. Trees without light.
   DLA: walkers that only wander (diffusion, no light, no field) stick when they touch the cluster.
   Eden (control): a random empty neighbour of the cluster is filled; no wandering.
   Measured: mass-radius dimension D from N against radius of gyration (N = 200 .. end).
B. Rings from a point source, two ways.
   Wave: u_tt = c^2 lap u (radially symmetric, 3D or 2D), driven sin(omega t) in r < r0.
         Rings = maxima of u along r in a snapshot.
   Diffusion front with precipitation (a test-tube chemistry): A from the source meets B in the gel,
         A + B -> C (mass action), C precipitates where it is above the supersaturation c_s, and grows
         on precipitate already there:  d_t = lam (c - c_p) if (c > c_s or d > 0) and c > c_p.
         Rings = maxima of the precipitate d along r.
   Fingerprint: successive spacing ratios s_{n+1}/s_n of the rings.

    python3 research/shapes.py   ->  research/results/shapes.json
"""
import json
import math
from pathlib import Path

import numpy as np

# ---------------------------------------------------------------- A. trees


def _neighbours(dim):
    out = []
    for a in range(dim):
        for s in (1, -1):
            v = [0] * dim
            v[a] = s
            out.append(tuple(v))
    return out


def dla(dim, n_particles, seed, return_points=False):
    rng = np.random.default_rng(seed)
    nb = _neighbours(dim)
    occ = {tuple([0] * dim)}
    pts = [np.zeros(dim)]
    rmax = 0.0
    rg = []
    while len(occ) < n_particles:
        r_launch = rmax + 5
        v = rng.standard_normal(dim)
        p = np.rint(v / np.linalg.norm(v) * r_launch).astype(int)
        while True:
            d = math.sqrt(float(p @ p))
            if d > 3 * r_launch + 20:          # wandered off: launch again
                v = rng.standard_normal(dim)
                p = np.rint(v / np.linalg.norm(v) * r_launch).astype(int)
                continue
            if d > rmax + 4:                    # far: a long jump that cannot touch the cluster
                v = rng.standard_normal(dim)
                p = p + np.rint(v / np.linalg.norm(v) * (d - rmax - 3)).astype(int)
                continue
            q = tuple(p)
            if any(tuple(x + y for x, y in zip(q, n)) in occ for n in nb):
                occ.add(q)
                pts.append(p.astype(float))
                rmax = max(rmax, d)
                break
            p = p + np.array(nb[rng.integers(len(nb))])
        if len(occ) % 50 == 0:
            P = np.array(pts)
            rg.append((len(occ), float(np.sqrt(((P - P.mean(0)) ** 2).sum(1).mean()))))
    return (rg, np.array(pts)) if return_points else rg


def eden(dim, n_particles, seed, return_points=False):
    rng = np.random.default_rng(seed)
    nb = _neighbours(dim)
    origin = tuple([0] * dim)
    occ = {origin}
    front = [tuple(n) for n in nb]
    front_set = set(front)
    pts = [np.zeros(dim)]
    rg = []
    while len(occ) < n_particles:
        i = int(rng.integers(len(front)))
        q = front[i]
        front[i] = front[-1]
        front.pop()
        front_set.discard(q)
        occ.add(q)
        pts.append(np.array(q, float))
        for n in nb:
            s = tuple(x + y for x, y in zip(q, n))
            if s not in occ and s not in front_set:
                front.append(s)
                front_set.add(s)
        if len(occ) % 50 == 0:
            P = np.array(pts)
            rg.append((len(occ), float(np.sqrt(((P - P.mean(0)) ** 2).sum(1).mean()))))
    return (rg, np.array(pts)) if return_points else rg


def dimension(rg):
    n = np.array([a for a, _ in rg if a >= 200], float)
    r = np.array([b for a, b in rg if a >= 200], float)
    return float(np.polyfit(np.log(r), np.log(n), 1)[0])


# ---------------------------------------------------------------- B. rings


def radial_lap(u, r, dr, dim):
    """(1/r^(dim-1)) d/dr (r^(dim-1) du/dr), zero slope at r = 0 and at the far end."""
    up = np.empty_like(u)
    up[1:-1] = (u[2:] - 2 * u[1:-1] + u[:-2]) / dr ** 2 + (dim - 1) / r[1:-1] * (u[2:] - u[:-2]) / (2 * dr)
    up[0] = dim * 2 * (u[1] - u[0]) / dr ** 2
    up[-1] = up[-2]
    return up


def ring_positions(f, r, rmin):
    """Local maxima of f along r beyond rmin, keeping only those above 10 % of the largest."""
    i = np.nonzero((f[1:-1] > f[:-2]) & (f[1:-1] >= f[2:]) & (r[1:-1] > rmin))[0] + 1
    if i.size == 0:
        return []
    top = f[i].max()
    return [float(r[j]) for j in i if f[j] >= 0.1 * top]


def ratios(pos):
    s = np.diff(pos)
    s = s[s > 0]
    return [float(s[i + 1] / s[i]) for i in range(len(s) - 1)]


def wave(dim, omega=1.0, c=1.0, R=200.0, dr=0.1, r0=1.0, T=150.0, return_field=False):
    r = np.arange(0, R, dr)
    dt = 0.4 * dr / c
    u = np.zeros_like(r)
    v = np.zeros_like(r)
    src = r < r0
    t = 0.0
    while t < T:
        v += dt * c * c * radial_lap(u, r, dr, dim)
        u += dt * v
        t += dt
        u[src] = math.sin(omega * t)
        v[src] = omega * math.cos(omega * t)
    front = c * T
    keep = r < 0.8 * front
    pos = ring_positions(np.where(keep, u, 0.0), r, rmin=10.0)
    out = {"rings": pos, "ratios": ratios(pos), "wavelength": 2 * math.pi * c / omega}
    return (out, r, u) if return_field else out


def liesegang(dim, a0, cs, b0=1.0, Da=1.0, Db=0.5, Dc=1.0, k=1.0, cp=0.1, lam=1.0, R=300.0, dr=0.5,
              r0=5.0, T=15000.0, return_field=False):
    r = np.arange(0, R, dr)
    dt = 0.2 * dr * dr / (2 * dim * max(Da, Db, Dc))
    a = np.zeros_like(r)
    b = np.full_like(r, b0)
    c = np.zeros_like(r)
    d = np.zeros_like(r)
    src = r < r0
    a[src], b[src] = a0, 0.0
    t = 0.0
    while t < T:
        rx = k * a * b
        prec = np.where(((c > cs) | (d > 0)) & (c > cp), lam * (c - cp), 0.0)
        a += dt * (Da * radial_lap(a, r, dr, dim) - rx)
        b += dt * (Db * radial_lap(b, r, dr, dim) - rx)
        c += dt * (Dc * radial_lap(c, r, dr, dim) + rx - prec)
        d += dt * prec
        a[src], b[src] = a0, 0.0
        t += dt
    pos = ring_positions(d, r, rmin=r0 + 2)
    out = {"rings": pos, "ratios": ratios(pos), "d_max": float(d.max())}
    return (out, r, d) if return_field else out


def main():
    res = {"A": {}, "B": {}}
    for dim, n in ((3, 4000), (2, 6000)):
        res["A"][f"{dim}d"] = {
            "dla": [dimension(dla(dim, n, s)) for s in (1, 2, 3)],
            "eden": [dimension(eden(dim, n, s)) for s in (1, 2, 3)]}
        print(dim, res["A"][f"{dim}d"], flush=True)
    for dim in (3, 2):
        res["B"][f"{dim}d"] = {"wave": wave(dim), "liesegang": {}}
        for a0 in (10.0, 30.0):
            for cs in (0.3, 0.5):
                res["B"][f"{dim}d"]["liesegang"][f"a0={a0},cs={cs}"] = liesegang(dim, a0, cs)
                print(dim, a0, cs, flush=True)
    Path("research/results").mkdir(parents=True, exist_ok=True)
    Path("research/results/shapes.json").write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
