"""Experiment 2 of docs/prereg/2026-12-15-heart-breath-and-plastic-k.md.

Does a lock leave a trace in the coupling strength K?  Sine circle map with
rotation pi (theta measured relative to the 3:1 lock):

    theta <- theta + 2*pi*D - K sin(theta),   D = pi - 3

Three conditions (all with the same base K_b):
  F  fixed:        K = K_b
  P  plastic, lag: K <- K + eps*(K_b + a*cos(theta) - K)
  I  instant copy: K = K_b + a*cos(theta)

Pure Python with floats, deterministic.  Run:  python3 research/plastic_k.py
"""

import json
import math
import sys

D = math.pi - 3.0
W0 = 2.0 * math.pi * D  # 0.8896: the lock threshold for fixed K
C = W0


def run_steps(theta, k, kb, mode, a, eps, n, record_last=0):
    """Iterate n laps; return theta, k and (max - min) of unwrapped theta over the last record_last laps."""
    lo = hi = None
    start_rec = n - record_last
    for i in range(n):
        if mode == "F":
            kk = kb
        elif mode == "I":
            kk = kb + a * math.cos(theta)
        else:
            kk = k
        new = theta + W0 - kk * math.sin(theta)
        if mode == "P":
            k = k + eps * (kb + a * math.cos(theta) - k)
        theta = new
        if i >= start_rec:
            if lo is None:
                lo = hi = theta
            elif theta < lo:
                lo = theta
            elif theta > hi:
                hi = theta
    span = (hi - lo) if lo is not None else 0.0
    # keep theta bounded without changing the map (sin, cos are 2*pi periodic)
    theta = math.fmod(theta, 2.0 * math.pi)
    return theta, k, span


def sweep(mode, a=0.3, eps=0.01, hold=2000, step=0.0025, lo=0.70, hi=1.00, window=200):
    n_up = int(round((hi - lo) / step))
    ups = [lo + i * step for i in range(n_up + 1)]
    downs = ups[::-1]
    theta, k = 0.0, lo
    rows = []
    for direction, ks in (("up", ups), ("down", downs[1:])):
        for kb in ks:
            theta, k, span = run_steps(theta, k, kb, mode, a, eps, hold, window)
            rows.append((direction, round(kb, 6), span < math.pi, k))
    up_lock = next((kb for d, kb, locked, _ in rows if d == "up" and locked), None)
    down_unlock = next((kb for d, kb, locked, _ in rows if d == "down" and not locked), None)
    # width: lowest locked K_b on the way down vs first locked K_b on the way up
    down_last_locked = None
    for d, kb, locked, _ in rows:
        if d == "down":
            if locked:
                down_last_locked = kb
            else:
                break
    width = (up_lock - down_last_locked) if (up_lock is not None and down_last_locked is not None) else None
    return {
        "mode": mode, "a": a, "eps": eps, "hold": hold, "step": step,
        "K_up": up_lock, "K_down_last_locked": down_last_locked, "K_down_first_unlocked": down_unlock,
        "W": width, "rows": rows,
    }


def forgetting(mode, rest, a=0.3, eps=0.01, n_phase=24, train=5000, kb_train=0.95, kb_rest=0.60, kb_test=0.86, test=3000):
    """Fraction of phase shifts after which the map is locked at kb_test after `rest` laps at kb_rest."""
    theta, k, _ = run_steps(0.0, kb_train, kb_train, mode, a, eps, train)
    locked = 0
    for j in range(n_phase):
        th = theta + 2.0 * math.pi * j / n_phase
        th, kk, _ = run_steps(th, k, kb_rest, mode, a, eps, rest)
        th, kk, span = run_steps(th, kk, kb_test, mode, a, eps, test, 200)
        locked += span < math.pi
    return locked / n_phase


def main():
    out = {"c": C, "sweeps": [], "forgetting": {}, "checks": []}
    for hold in (500, 2000, 8000):
        for mode in ("F", "I", "P"):
            r = sweep(mode, hold=hold)
            print(f"hold {hold:5d} {mode}: K_up={r['K_up']}  K_down(last locked)={r['K_down_last_locked']}  W={r['W']}", flush=True)
            r.pop("rows") if hold != 2000 else None
            out["sweeps"].append(r)
    rests = (5, 10, 20, 50, 100, 200, 500, 1000, 2000)
    for mode in ("F", "I", "P"):
        out["forgetting"][mode] = {r: forgetting(mode, r) for r in rests}
        print("forget", mode, out["forgetting"][mode], flush=True)
    # robustness checks named in the pre-registration
    for kw in ({"step": 0.001}, {"eps": 0.003}, {"eps": 0.03}, {"a": 0.2}, {"a": 0.4}):
        for mode in ("F", "I", "P"):
            r = sweep(mode, hold=2000, **kw)
            r.pop("rows")
            out["checks"].append(r)
            print("check", kw, mode, "K_up", r["K_up"], "K_down", r["K_down_last_locked"], "W", r["W"], flush=True)
    for e in (0.003, 0.03):
        f = {r: forgetting("P", r, eps=e) for r in rests}
        out["forgetting"][f"P_eps{e}"] = f
        print("forget P eps", e, f, flush=True)
    path = sys.argv[1] if len(sys.argv) > 1 else "plastic_k_results.json"
    with open(path, "w") as fh:
        json.dump(out, fh)


if __name__ == "__main__":
    main()
