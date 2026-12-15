/**
 * The torus's "yin and yang": what is forced by theorems, and when the ☯ shape appears.
 *
 * Coordinates on the torus: u round the axis, v round the tube; R is the ring's radius, r the
 * tube's. The point is ((R + r cos v) cos u, (R + r cos v) sin u, r sin v).
 *
 * Forced for every torus and every flow on it (theorems, checked here numerically):
 *   - Gauss–Bonnet: the outer half (K > 0) bends by +4π, the inner half (K < 0) by −4π.
 *   - Stokes: the rotation of any flow on the closed surface adds up to zero (this one holds on
 *     every closed surface, the sphere too; it is not special to the torus).
 *   - Poincaré–Hopf: turning centres (index +1) and saddles (index −1) are equally many.
 * Inside each half of the 1:1 split (a band, Euler number 0) centres and saddles are equally many
 * only when the flow does not turn round along the band's edge (for instance when the edge is a
 * streamline). Not for every flow: random flows break it in one band and the other band makes up
 * the difference (see the tests).
 *
 * The ☯ shape: split the surface by a line that goes once round the tube per turn round the axis
 * (v = u + c) and its half-turn copy, and look straight down when R = r.
 */

/* ── shape ──────────────────────────────────────────────────────────────────────────── */

/** total Gaussian curvature of the outer (K > 0) and inner (K < 0) parts, by integration */
export function curvatureSplit(R: number, r: number, n = 4000): { outer: number; inner: number } {
  let outer = 0,
    inner = 0
  for (let j = 0; j < n; j++) {
    const v = ((j + 0.5) * 2 * Math.PI) / n
    // Gaussian curvature and area element, integrated over u already
    const K = Math.cos(v) / (r * (R + r * Math.cos(v))),
      dA = r * (R + r * Math.cos(v)) * ((2 * Math.PI) / n) * 2 * Math.PI,
      kdA = K * dA
    if (kdA > 0) outer += kdA
    else inner += kdA
  }
  return { outer, inner }
}

/**
 * The surface point seen from straight above (upper side) or below (lower side) at (X, Y), or
 * null outside the torus.
 */
export function seenFrom(
  R: number,
  r: number,
  X: number,
  Y: number,
  side: 'above' | 'below',
): { u: number; v: number } | null {
  const q = (Math.hypot(X, Y) - R) / r
  if (Math.abs(q) > 1) return null
  let u = Math.atan2(Y, X)
  if (u < 0) u += 2 * Math.PI
  const v = Math.acos(q)
  return { u, v: side === 'above' ? v : 2 * Math.PI - v }
}

/** which half a point is in, for the split by v = p·u (+ shift) and its half-turn copy */
export const yangSide = (u: number, v: number, p: number, shift = 0) => Math.sin(v - p * u - shift) > 0

/* ── flows on the torus ─────────────────────────────────────────────────────────────── */

/**
 * The simplest flow whose two halves are the 1:1 bands and which turns inside each half: stream
 * function ψ = sin(v − u) + ε cos u. Its zero line is the ☯'s S (for ε < 1); it has one centre and
 * one saddle in each half.
 */
export const seedFlow = (u: number, v: number, eps = 0.35) => Math.sin(v - u) + eps * Math.cos(u)

export interface CriticalPoint {
  /** grid cell (i along u, j along v), and +1 centre / −1 saddle */
  i: number
  j: number
  index: 1 | -1
  /** sign of ψ there: which half it is in */
  half: 1 | -1
}

/**
 * Centres and saddles of a periodic N × N stream function (index [j·N + i], i along u, j along v):
 * the winding of its gradient round each grid cell.
 */
export function criticalPoints(psi: ArrayLike<number>, N: number): CriticalPoint[] {
  const at = (i: number, j: number) => psi[(((j % N) + N) % N) * N + (((i % N) + N) % N)]!
  const ang = new Float64Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      ang[j * N + i] = Math.atan2(at(i, j + 1) - at(i, j - 1), at(i + 1, j) - at(i - 1, j))
  const a = (i: number, j: number) => ang[(j % N) * N + (i % N)]!
  const wrap = (d: number) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI))
  const out: CriticalPoint[] = []
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const c = [a(i, j), a(i + 1, j), a(i + 1, j + 1), a(i, j + 1)]
      let w = 0
      for (let k = 0; k < 4; k++) w += wrap(c[(k + 1) % 4]! - c[k]!)
      const index = Math.round(w / (2 * Math.PI))
      if (index === 1 || index === -1) {
        const m = (at(i, j) + at(i + 1, j) + at(i, j + 1) + at(i + 1, j + 1)) / 4
        out.push({ i, j, index, half: m > 0 ? 1 : -1 })
      }
    }
  return out
}

/** a random smooth periodic stream function: a few Fourier modes with |k| ≤ kmax */
export function randomFlow(N: number, seed: number, kmax = 4): Float64Array {
  let s = seed >>> 0
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const modes: [number, number, number, number][] = []
  for (let kx = 0; kx <= kmax; kx++)
    for (let ky = -kmax; ky <= kmax; ky++) {
      if ((kx === 0 && ky <= 0) || kx * kx + ky * ky > kmax * kmax) continue
      modes.push([kx, ky, rand() - 0.5, 2 * Math.PI * rand()])
    }
  const f = new Float64Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (2 * Math.PI * i) / N,
        y = (2 * Math.PI * j) / N
      let v = 0
      for (const [kx, ky, a, ph] of modes) v += a * Math.cos(kx * x + ky * y + ph)
      f[j * N + i] = v
    }
  return f
}

/* ── two rhythms on the torus: locking and beats ────────────────────────────────────── */

/**
 * The phase difference φ of two coupled rotations (Adler's equation): dφ/dt = Δω − K sin φ.
 * The ☯ turns by φ. If |Δω| ≤ K, φ settles (the two rhythms are locked: a still ☯); just above,
 * φ stays almost still and then turns by 2π quickly, again and again: a beat, period
 * 2π / √(Δω² − K²).
 */
export function adlerStep(phi: number, dw: number, K: number, dt: number): number {
  const f = (p: number) => dw - K * Math.sin(p)
  const k1 = f(phi),
    k2 = f(phi + 0.5 * dt * k1),
    k3 = f(phi + 0.5 * dt * k2),
    k4 = f(phi + dt * k3)
  return phi + (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4)
}

/** the beat period from the formula (Infinity when locked) */
export const beatPeriod = (dw: number, K: number) =>
  Math.abs(dw) <= K ? Infinity : (2 * Math.PI) / Math.sqrt(dw * dw - K * K)
