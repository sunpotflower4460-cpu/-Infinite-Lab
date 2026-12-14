/**
 * The heart's torus: the vortex ring that the mitral inflow rolls up in the left ventricle.
 *
 * Model (inviscid, axisymmetric, no swirl — the classic "slug" picture of a starting jet):
 *  - Blood from the atrium enters through the mitral orifice (diameter D) with the E-wave speed
 *    U(t) = U_max · sin(π t / T) for 0 ≤ t ≤ T. The inflow tract is a straight tube of radius
 *    R₀ = D/2 ending at z = 0; its wall carries bound vorticity of density U(t) (a semi-infinite
 *    solenoid gives exactly U inside and 0 outside).
 *  - At the edge the boundary layer leaves the wall as a free shear layer. Its circulation flux
 *    is dΓ/dt = ½ U(t)² (the velocity jump U across the layer, carried away at the mean speed
 *    U/2). Each time step releases one vortex ring element of strength ½ U² Δt at the edge.
 *  - Every free element then moves with the velocity all elements induce (Biot–Savart for
 *    coaxial circular rings, Lamb's stream function, regularised with Krasny's δ). Nothing tells
 *    the sheet where to go: whether it rolls up, how big the ring gets and how fast it moves are
 *    outputs.
 *  - Blood itself is followed with passive tracers (atrial blood starts inside the tube,
 *    ventricular blood fills the space in front of it).
 *
 * Units: cm, s. Circulation in cm²/s.
 */

export interface HeartOptions {
  /** Effective mitral orifice diameter (cm). */
  diameterCm?: number
  /** E-wave peak speed (cm/s). */
  peakCmS?: number
  /** E-wave duration (s). */
  durationS?: number
  /** Time step (s). */
  dt?: number
  /** Core regularisation δ as a fraction of R₀. */
  deltaFrac?: number
  /** Tracer grid resolution (1 = default). */
  tracerDensity?: number
}

export const DEFAULTS = {
  diameterCm: 2.5,
  peakCmS: 70,
  durationS: 0.18,
  dt: 0.001,
  deltaFrac: 0.2,
  tracerDensity: 1,
} as const

/** Blood's kinematic viscosity (cm²/s), for the Reynolds number only (the model is inviscid). */
export const BLOOD_NU = 0.035

export interface HeartState {
  o: Required<HeartOptions>
  R0: number
  delta: number
  t: number
  steps: number
  /** free ring elements: radius, axial position, circulation */
  n: number
  r: Float64Array
  z: Float64Array
  g: Float64Array
  /** bound tube rings (fixed); strength per unit U */
  br: Float64Array
  bz: Float64Array
  bdz: Float64Array
  /** tracers: r, z, azimuth (for drawing), kind (0 atrial, 1 ventricular) */
  tr: Float64Array
  tz: Float64Array
  tth: Float64Array
  tkind: Uint8Array
  /** circulation shed so far and stroke length so far (∫U dt) */
  shed: number
  stroke: number
}

export function speedAt(o: Required<HeartOptions>, t: number): number {
  return t >= 0 && t <= o.durationS ? o.peakCmS * Math.sin((Math.PI * t) / o.durationS) : 0
}

/** Stroke length of the whole E-wave over the diameter, L/D = 2 U_max T / (π D). */
export function strokeRatio(o: Required<HeartOptions>): number {
  return (2 * o.peakCmS * o.durationS) / (Math.PI * o.diameterCm)
}

export function newHeart(opts: HeartOptions = {}): HeartState {
  const o: Required<HeartOptions> = { ...DEFAULTS, ...opts }
  const R0 = o.diameterCm / 2
  const cap = Math.ceil(o.durationS / o.dt) + 4
  // bound tube: 4 D long, rings graded finer toward the edge
  const NB = 64
  const L = 4 * o.diameterCm
  const br = new Float64Array(NB),
    bz = new Float64Array(NB),
    bdz = new Float64Array(NB)
  const edge = (s: number) => -L * s * s // s ∈ [0, 1], fine near s = 0
  for (let k = 0; k < NB; k++) {
    const z0 = edge(k / NB),
      z1 = edge((k + 1) / NB)
    br[k] = R0
    bz[k] = 0.5 * (z0 + z1)
    bdz[k] = z0 - z1
  }
  // tracers
  const tr: number[] = [],
    tz: number[] = [],
    tkind: number[] = []
  const dens = o.tracerDensity
  const stroke = strokeRatio(o) * o.diameterCm
  const nr = Math.round(5 * dens),
    nzA = Math.round(14 * dens)
  for (let i = 0; i < nr; i++)
    for (let j = 0; j < nzA; j++) {
      tr.push(((i + 0.5) / nr) * R0 * 0.92)
      tz.push(-((j + 0.5) / nzA) * Math.min(stroke * 1.1, L * 0.9))
      tkind.push(0)
    }
  const nrV = Math.round(9 * dens),
    nzV = Math.round(14 * dens)
  for (let i = 0; i < nrV; i++)
    for (let j = 0; j < nzV; j++) {
      tr.push(((i + 0.5) / nrV) * 2.4 * R0)
      tz.push(((j + 0.5) / nzV) * 4 * o.diameterCm)
      tkind.push(1)
    }
  const golden = Math.PI * (3 - Math.sqrt(5))
  return {
    o,
    R0,
    delta: o.deltaFrac * R0,
    t: 0,
    steps: 0,
    n: 0,
    r: new Float64Array(cap),
    z: new Float64Array(cap),
    g: new Float64Array(cap),
    br,
    bz,
    bdz,
    tr: Float64Array.from(tr),
    tz: Float64Array.from(tz),
    tth: Float64Array.from(tr, (_, i) => i * golden),
    tkind: Uint8Array.from(tkind),
    shed: 0,
    stroke: 0,
  }
}

/** Complete elliptic integrals K(m), E(m) (parameter m = k²) by the arithmetic–geometric mean. */
export function ellipticKE(m: number): [number, number] {
  let a = 1,
    b = Math.sqrt(1 - m),
    sum = m / 2,
    p = 0.5
  for (let it = 0; it < 30 && Math.abs(a - b) > 1e-15 * a; it++) {
    const c = (a - b) / 2
    const an = (a + b) / 2
    b = Math.sqrt(a * b)
    a = an
    p *= 2
    sum += p * c * c
  }
  const K = Math.PI / (2 * a)
  return [K, K * (1 - sum)]
}

/**
 * Stream function of a ring (radius a, at z₀, circulation Γ), δ-regularised:
 * ψ = (Γ/2π)·√A·F(m), A = (z−z₀)² + (r+a)² + δ², m = 4ra/A, F = (1 − m/2)K(m) − E(m).
 */
export function ringPsi(r: number, z: number, a: number, z0: number, G: number, delta: number): number {
  const x = z - z0
  const A = x * x + (r + a) ** 2 + delta * delta
  const m = (4 * r * a) / A
  return (G / (2 * Math.PI)) * Math.sqrt(A) * F(m)[0]
}

function F(m: number): [number, number] {
  if (m < 1e-3) return [(Math.PI / 32) * m * m * (1 + 0.75 * m), (Math.PI / 32) * (2 * m + 2.25 * m * m)]
  const [K, E] = ellipticKE(m)
  const dK = (E - (1 - m) * K) / (2 * m * (1 - m))
  const dE = (E - K) / (2 * m)
  return [(1 - m / 2) * K - E, -K / 2 + (1 - m / 2) * dK - dE]
}

/**
 * Velocity (u_r, u_z) at (r, z) induced by a ring: u_z = (1/r) ∂ψ/∂r, u_r = −(1/r) ∂ψ/∂z.
 * Adds into out[0], out[1].
 */
export function ringVelocity(
  r: number,
  z: number,
  a: number,
  z0: number,
  G: number,
  delta: number,
  out: [number, number],
): void {
  const x = z - z0
  const A = x * x + (r + a) ** 2 + delta * delta
  const sA = Math.sqrt(A)
  const c = G / (2 * Math.PI)
  if (r < 1e-9 * (a + delta)) {
    out[1] += (G * a * a) / (2 * A * sA)
    return
  }
  const m = (4 * r * a) / A
  const [f, df] = F(m)
  const dmdr = (4 * a) / A - (8 * r * a * (r + a)) / (A * A)
  const dmdx = (-8 * r * a * x) / (A * A)
  const dpdr = c * (((r + a) / sA) * f + sA * df * dmdr)
  const dpdx = c * ((x / sA) * f + sA * df * dmdx)
  out[0] += -dpdx / r
  out[1] += dpdr / r
}

const tmp: [number, number] = [0, 0]

/** Velocity at a point from all bound and free rings at time t (positions given). */
function velocity(
  s: HeartState,
  U: number,
  fr: Float64Array,
  fz: Float64Array,
  r: number,
  z: number,
  out: [number, number],
): void {
  out[0] = 0
  out[1] = 0
  const d = s.delta
  if (U !== 0)
    for (let k = 0; k < s.br.length; k++) ringVelocity(r, z, s.br[k]!, s.bz[k]!, U * s.bdz[k]!, d, out)
  for (let j = 0; j < s.n; j++) ringVelocity(r, z, fr[j]!, fz[j]!, s.g[j]!, d, out)
}

/** The velocity field at arbitrary points, for drawing and measuring. */
export function velocityAt(s: HeartState, r: number, z: number): [number, number] {
  const out: [number, number] = [0, 0]
  velocity(s, speedAt(s.o, s.t), s.r, s.z, r, z, out)
  return out
}

/** Stream function at a point (all rings, bound and free). */
export function psiAt(s: HeartState, r: number, z: number): number {
  const U = speedAt(s.o, s.t)
  let p = 0
  for (let k = 0; k < s.br.length; k++) p += ringPsi(r, z, s.br[k]!, s.bz[k]!, U * s.bdz[k]!, s.delta)
  for (let j = 0; j < s.n; j++) p += ringPsi(r, z, s.r[j]!, s.z[j]!, s.g[j]!, s.delta)
  return p
}

let scratch: { k1: Float64Array; mid: Float64Array } | null = null

/**
 * One step (Heun / RK2) for free elements and tracers, then shed a new element at the edge.
 */
export function stepHeart(s: HeartState): HeartState {
  const dt = s.o.dt
  const n = s.n,
    nt = s.tr.length
  const total = n + nt
  if (!scratch || scratch.k1.length < 2 * total) {
    scratch = { k1: new Float64Array(2 * total + 64), mid: new Float64Array(2 * total + 64) }
  }
  const { k1, mid } = scratch
  const U0 = speedAt(s.o, s.t),
    U1 = speedAt(s.o, s.t + dt)
  const pos = (i: number): [number, number] => (i < n ? [s.r[i]!, s.z[i]!] : [s.tr[i - n]!, s.tz[i - n]!])
  // stage 1
  for (let i = 0; i < total; i++) {
    const [r, z] = pos(i)
    velocity(s, U0, s.r, s.z, r, z, tmp)
    k1[2 * i] = tmp[0]
    k1[2 * i + 1] = tmp[1]
    mid[2 * i] = Math.abs(r + dt * tmp[0]) // reflect through the axis
    mid[2 * i + 1] = z + dt * tmp[1]
  }
  // stage 2 (elements at their predicted positions)
  const pr = new Float64Array(n),
    pz = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    pr[i] = mid[2 * i]!
    pz[i] = mid[2 * i + 1]!
  }
  for (let i = 0; i < total; i++) {
    velocity(s, U1, pr, pz, mid[2 * i]!, mid[2 * i + 1]!, tmp)
    const [r, z] = pos(i)
    const nr = Math.abs(r + 0.5 * dt * (k1[2 * i]! + tmp[0]))
    const nz = z + 0.5 * dt * (k1[2 * i + 1]! + tmp[1])
    if (i < n) {
      s.r[i] = nr
      s.z[i] = nz
    } else {
      s.tr[i - n] = nr
      s.tz[i - n] = nz
    }
  }
  // shed: circulation flux ½U² over the step (midpoint speed), released half a step downstream
  const Um = speedAt(s.o, s.t + dt / 2)
  if (Um > 0) {
    s.r[s.n] = s.R0
    s.z[s.n] = 0.25 * Um * dt
    s.g[s.n] = 0.5 * Um * Um * dt
    s.shed += s.g[s.n]!
    s.n++
  }
  s.stroke += Um * dt
  s.t += dt
  s.steps++
  return s
}

/* ── measuring (reads the state, never changes it) ─────────────────────────────────────── */

/**
 * The rolled-up core: the element with the most circulation within h = 0.3 R₀ around it, then
 * the circulation-weighted centre of everything within h of that (twice). Only elements that
 * have left the tube (z > 0) count.
 */
export function findCore(s: HeartState): { rc: number; zc: number; gamma: number } | null {
  const h = 0.3 * s.R0
  let best = -1,
    bestG = 0
  for (let i = 0; i < s.n; i++) {
    if (s.z[i]! <= 0) continue
    let g = 0
    for (let j = 0; j < s.n; j++) if (Math.hypot(s.r[j]! - s.r[i]!, s.z[j]! - s.z[i]!) < h) g += s.g[j]!
    if (g > bestG) {
      bestG = g
      best = i
    }
  }
  if (best < 0) return null
  let rc = s.r[best]!,
    zc = s.z[best]!,
    gamma = 0
  for (let pass = 0; pass < 2; pass++) {
    let sr = 0,
      sz = 0,
      sg = 0
    for (let j = 0; j < s.n; j++)
      if (Math.hypot(s.r[j]! - rc, s.z[j]! - zc) < h) {
        sr += s.r[j]! * s.g[j]!
        sz += s.z[j]! * s.g[j]!
        sg += s.g[j]!
      }
    if (sg === 0) break
    rc = sr / sg
    zc = sz / sg
    gamma = sg
  }
  return { rc, zc, gamma }
}

export interface Observer {
  core: { t: number; rc: number; zc: number }[]
  /** unwrapped angle of each tracer around the core (rad) */
  angle: Float64Array
  last: Float64Array
  seen: Uint8Array
}

export function newObserver(s: HeartState): Observer {
  const nt = s.tr.length
  return { core: [], angle: new Float64Array(nt), last: new Float64Array(nt), seen: new Uint8Array(nt) }
}

/** Record the core position and how far each tracer has turned around it. Call after each step. */
export function observe(s: HeartState, ob: Observer): void {
  const c = findCore(s)
  if (!c) return
  ob.core.push({ t: s.t, rc: c.rc, zc: c.zc })
  // follow tracers only once the core is a ring (it has left the edge region)
  if (c.zc < 0.4 * s.R0) return
  for (let i = 0; i < s.tr.length; i++) {
    const a = Math.atan2(s.tz[i]! - c.zc, s.tr[i]! - c.rc)
    if (ob.seen[i]) {
      let d = a - ob.last[i]!
      if (d > Math.PI) d -= 2 * Math.PI
      if (d < -Math.PI) d += 2 * Math.PI
      ob.angle[i]! += d
    }
    ob.last[i] = a
    ob.seen[i] = 1
  }
}

/** Ring speed from the core's motion over the last `window` seconds. */
export function ringSpeed(ob: Observer, window = 0.02): number | null {
  const n = ob.core.length
  if (n < 3) return null
  const end = ob.core[n - 1]!
  let k = n - 1
  while (k > 0 && end.t - ob.core[k - 1]!.t <= window) k--
  const start = ob.core[k]!
  return end.t > start.t ? (end.zc - start.zc) / (end.t - start.t) : null
}

export interface RingReading {
  rc: number
  zc: number
  /** speed of the core (cm/s) */
  speed: number
  /** circulation inside the closed bubble (cm²/s) */
  ringGamma: number
  /** circulation-weighted rms distance of the ring's elements from the core (cm) */
  coreRadius: number
  /** Kelvin's speed for this Γ, R and core size (Gaussian core, Saffman's constant) */
  kelvin: number
  /** tracers that have turned at least once around the core, and the most turns */
  looped: number
  maxTurns: number
}

/**
 * The ring is what travels with the core inside a closed streamline: in the frame moving with
 * the ring, ψ' = ψ − ½·U·r² > 0 (Hill's "vortex bubble"). Elements there are counted as the ring.
 */
export function readRing(s: HeartState, ob: Observer): RingReading | null {
  const c = ob.core[ob.core.length - 1]
  const U = ringSpeed(ob)
  if (!c || U === null || U <= 0) return null
  let G = 0,
    m2 = 0
  for (let i = 0; i < s.n; i++) {
    const r = s.r[i]!,
      z = s.z[i]!
    if (z <= 0) continue
    if (psiAt(s, r, z) - 0.5 * U * r * r <= 0) continue
    G += s.g[i]!
    m2 += s.g[i]! * ((r - c.rc) ** 2 + (z - c.zc) ** 2)
  }
  const a = Math.sqrt(m2 / Math.max(G, 1e-12))
  const coreRadius = Math.max(a, 1e-6)
  const kelvin = (G / (4 * Math.PI * c.rc)) * (Math.log((8 * c.rc) / coreRadius) - 0.558)
  let looped = 0,
    maxTurns = 0
  for (let i = 0; i < s.tr.length; i++) {
    const turns = Math.abs(ob.angle[i]!) / (2 * Math.PI)
    if (turns >= 1) looped++
    maxTurns = Math.max(maxTurns, turns)
  }
  return { rc: c.rc, zc: c.zc, speed: U, ringGamma: G, coreRadius, kelvin, looped, maxTurns }
}
