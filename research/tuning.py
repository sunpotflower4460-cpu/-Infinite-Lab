"""T3 of docs/NEXT_IDEAS.md, registered in docs/prereg/2026-12-15c-tuning.md.

Radio knob: who locks with whom when rotors talk only through pulses?

Nine rotors.  Station A: 4 rotors near 1.00 turns per time unit; station B: 4 rotors near 1.50;
the knob rotor k, whose natural rate w_k is swept.  Each rotor emits a short pulse every time it
passes phase 0; a pulse pulls every other rotor's phase towards 0 (the same push as the Sync lever):

    dtheta_i/dt = 2 pi w_i - (K / (N-1)) * sum_{j != i} P(theta_j) * sin(theta_i)
    P(theta) = exp(kappa (cos theta - 1)) / I0(kappa) e^{-kappa}   (mean 1 over a turn), kappa = 10

Nothing in the law says which rotors should lock or at which ratio.  Measured, after a transient:
  Omega_i  mean rate over the last window
  lock(i, j, p:q)  q*theta_i - p*theta_j stays bounded: |mean exp(i(q theta_i - p theta_j))| >= 0.9
                   and |q Omega_i - p Omega_j| < 1e-3, for p, q <= 4 coprime (smallest such pair)

    python3 research/tuning.py      ->  research/results/tuning.json
"""

import json
import math
import sys
from pathlib import Path

import numpy as np

KAPPA = 10.0
NORM = 1.0 / np.i0(KAPPA) / math.exp(-KAPPA)  # makes the pulse average 1 over a turn
STATION_A = [1.000, 1.010, 0.990, 1.005]
STATION_B = [1.500, 1.512, 1.490, 1.506]
DT = 0.01
T_TRANS, T_MEAS = 300.0, 300.0
RHO_MIN, DOMEGA = 0.9, 1e-3
RATIOS = sorted({(p // math.gcd(p, q), q // math.gcd(p, q)) for p in range(1, 5) for q in range(1, 5)},
                key=lambda r: (r[0] + r[1], r))


def pulse(theta):
    return NORM * np.exp(KAPPA * (np.cos(theta) - 1.0))


def deriv(theta, w, K):
    n = theta.shape[-1]
    P = pulse(theta)
    total = P.sum(axis=-1, keepdims=True) - P
    return 2 * np.pi * w - K / (n - 1) * total * np.sin(theta)


def integrate(theta, w, K, T, record=False):
    """RK4. theta, w: (B, N). Returns final theta (unwrapped) and, if record, samples every 0.05."""
    steps = int(round(T / DT))
    every = int(round(0.05 / DT))
    rec = []
    for s in range(steps):
        k1 = deriv(theta, w, K)
        k2 = deriv(theta + 0.5 * DT * k1, w, K)
        k3 = deriv(theta + 0.5 * DT * k2, w, K)
        k4 = deriv(theta + DT * k3, w, K)
        theta = theta + DT / 6 * (k1 + 2 * k2 + 2 * k3 + k4)
        if record and s % every == 0:
            rec.append(theta.copy())
    return theta, (np.array(rec) if record else None)


def locks(rec):
    """rec: (time, B, N) unwrapped phases. Returns Omega (B, N) and, per batch, list of (i, j, p, q, rho)."""
    span = rec[-1] - rec[0]
    tspan = (rec.shape[0] - 1) * 0.05
    omega = span / (2 * np.pi * tspan)
    out = []
    for b in range(rec.shape[1]):
        found = []
        n = rec.shape[2]
        for i in range(n):
            for j in range(i + 1, n):
                for p, q in RATIOS:
                    if abs(q * omega[b, i] - p * omega[b, j]) >= DOMEGA:
                        continue
                    rho = abs(np.mean(np.exp(1j * (q * rec[:, b, i] - p * rec[:, b, j]))))
                    if rho >= RHO_MIN:
                        found.append((i, j, p, q, round(float(rho), 4)))
                        break
        out.append(found)
    return omega, out


def summarise(omega_row, found, knob=8):
    """What the knob rotor (index 8) is locked with, and the state of the stations.
    Ratios are written as rate of the later rotor : rate of the earlier one (knob : station, B : A)."""
    with_a = [(p, q) for i, j, p, q, _ in found if j == knob and i < 4]
    with_b = [(p, q) for i, j, p, q, _ in found if j == knob and 4 <= i < 8]
    ab = [(p, q) for i, j, p, q, _ in found if i < 4 <= j < 8]
    a_in = sum(1 for i, j, p, q, _ in found if i < 4 and j < 4 and (p, q) == (1, 1))
    b_in = sum(1 for i, j, p, q, _ in found if 4 <= i < 8 and 4 <= j < 8 and (p, q) == (1, 1))
    return {"omega_knob": round(float(omega_row[knob]), 5),
            "with_A": [f"{q}:{p}" for p, q in with_a], "with_B": [f"{q}:{p}" for p, q in with_b],
            "A_pairs_locked": a_in, "B_pairs_locked": b_in, "A_B_pairs": [f"{q}:{p}" for p, q in ab]}


def init(B, seed):
    rng = np.random.default_rng(seed)
    return np.tile(rng.uniform(0, 2 * np.pi, 9), (B, 1))


def main():
    knobs = np.round(np.arange(0.70, 2.30 + 1e-9, 0.005), 3)
    stations = np.array(STATION_A + STATION_B)
    res = {"knobs": knobs.tolist(), "K": {}}
    for K in (0.0, 0.1, 0.3):
        print("K", K, file=sys.stderr)
        w = np.column_stack([np.tile(stations, (len(knobs), 1)), knobs])
        th, _ = integrate(init(len(knobs), 7), w, K, T_TRANS)
        _, rec = integrate(th, w, K, T_MEAS, record=True)
        omega, found = locks(rec)
        indep = [summarise(omega[b], found[b]) for b in range(len(knobs))]
        if K == 0.0:  # control: locks without coupling are coincidences of the chosen rates
            res["K"][str(K)] = {"independent": indep}
            continue
        # continuation sweeps: up and down, each knob value starting from the previous end state
        sweeps = {}
        for name, order in (("up", range(len(knobs))), ("down", range(len(knobs) - 1, -1, -1))):
            th = init(1, 7)
            out = {}
            for b in order:
                wb = np.append(stations, knobs[b])[None, :]
                th, _ = integrate(th, wb, K, 100.0)
                th, rec = integrate(th, wb, K, 100.0, record=True)
                om, fd = locks(rec)
                out[b] = summarise(om[0], fd[0])
            sweeps[name] = [out[b] for b in range(len(knobs))]
            print(name, file=sys.stderr)
        res["K"][str(K)] = {"independent": indep, "up": sweeps["up"], "down": sweeps["down"]}
    Path("research/results").mkdir(parents=True, exist_ok=True)
    Path("research/results/tuning.json").write_text(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    main()
