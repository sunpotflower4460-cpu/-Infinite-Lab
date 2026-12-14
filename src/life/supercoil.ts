import { segmentSolidAngle } from './dna'

/**
 * DNA stage 2: supercoiling of a closed DNA ring, from elasticity alone.
 *
 * The duplex axis is a closed chain of N straight segments (≈ 8 nm each). Its energy (in kT):
 *   bending     E_b = (Lp / b) · Σ (1 − cos θᵢ)            Lp = 50 nm (bending persistence length)
 *   twist       E_t = 2π² · (Lt / L) · (ΔLk − Wr)²         Lt = 75 nm (torsional persistence length)
 *   stretching  E_s = (k_s / 2) · Σ (|eᵢ| / b − 1)²         (keeps the length; very stiff)
 *   contact     E_c = (k_c / 2) · Σ (d − rᵢⱼ)² for rᵢⱼ < d  d = 6 nm (the duplex cannot pass itself)
 *
 * ΔLk (how many turns were added to or removed from the relaxed ring) is fixed: the strands are
 * covalently closed. White's formula Lk = Tw + Wr says the extra turns can sit as twist (Tw) or as
 * writhe (Wr, the coiling of the axis itself). For an isotropic rod the twist spreads evenly, which
 * gives E_t above. Nothing in the rule names a shape: the axis starts as a circle with a tiny
 * deterministic wobble and moves downhill in energy (FIRE minimisation, no thermal noise).
 *
 * Known result used as a check (Zajac 1962): the circle stays the minimum while
 * |ΔLk| < √3 · Lp / Lt ≈ 1.15 and buckles beyond it.
 */
export const LP_NM = 50
export const LT_NM = 75
export const CONTACT_NM = 6
export const SEGMENT_NM = 8
export const ZAJAC = (Math.sqrt(3) * LP_NM) / LT_NM

const K_STRETCH = 400
const K_CONTACT = 400

export interface CoilState {
  N: number
  /** Segment length (nm). */
  b: number
  lengthNm: number
  deltaLk: number
  /** Vertex positions in units of b (xyz…). */
  x: Float64Array
  v: Float64Array
  dt: number
  alpha: number
  positive: number
  steps: number
  energy: number
  writhe: number
  maxForce: number
  /** Steps undone because the axis would have passed through itself. */
  rejected: number
  /** Cached ∂Wr/∂x and the step it was computed at. */
  grad?: Float64Array
  gradStep: number
}

export interface CoilOptions {
  bp: number
  deltaLk: number
  /** Initial wobble (units of b). */
  wobble?: number
}

export function segmentsFor(bp: number): number {
  return Math.max(24, Math.min(80, Math.round((bp * 0.34) / SEGMENT_NM)))
}

export function newCoil({ bp, deltaLk, wobble = 0.02 }: CoilOptions): CoilState {
  const N = segmentsFor(bp)
  const lengthNm = bp * 0.34
  const b = lengthNm / N
  const R = 1 / (2 * Math.sin(Math.PI / N)) // regular N-gon with unit sides
  const x = new Float64Array(3 * N)
  for (let i = 0; i < N; i++) {
    const u = (2 * Math.PI * i) / N
    x[3 * i] = R * Math.cos(u)
    x[3 * i + 1] = R * Math.sin(u)
    x[3 * i + 2] = wobble * (Math.cos(2 * u) + 0.5 * Math.sin(3 * u))
  }
  const s: CoilState = {
    N,
    b,
    lengthNm,
    deltaLk,
    x,
    v: new Float64Array(3 * N),
    dt: 0.01,
    alpha: 0.1,
    positive: 0,
    steps: 0,
    energy: 0,
    writhe: 0,
    maxForce: Infinity,
    rejected: 0,
    gradStep: -Infinity,
  }
  s.writhe = writhe(x, N)
  s.energy = energyOf(s).total
  return s
}

/** Writhe of the closed polygon (Gauss integral, exact for polygons). */
export function writhe(x: ArrayLike<number>, N: number): number {
  let total = 0
  for (let i = 0; i < N; i++)
    for (let j = i + 2; j < N; j++) {
      if (i === 0 && j === N - 1) continue // adjacent through the closure
      total += pairOmega(x, N, i, j)
    }
  return total / (2 * Math.PI)
}

function pairOmega(x: ArrayLike<number>, N: number, i: number, j: number): number {
  const i2 = (i + 1) % N,
    j2 = (j + 1) % N
  return segmentSolidAngle(
    x[3 * i]!,
    x[3 * i + 1]!,
    x[3 * i + 2]!,
    x[3 * i2]!,
    x[3 * i2 + 1]!,
    x[3 * i2 + 2]!,
    x[3 * j]!,
    x[3 * j + 1]!,
    x[3 * j + 2]!,
    x[3 * j2]!,
    x[3 * j2 + 1]!,
    x[3 * j2 + 2]!,
  )
}

/** Writhe contributions (× 2π) of all pairs that involve segment k−1 or segment k. */
function localOmega(x: ArrayLike<number>, N: number, k: number): number {
  const a = (k - 1 + N) % N,
    b = k
  let total = 0
  for (let j = 0; j < N; j++) {
    if (j !== a && j !== b && Math.abs(j - a) !== 1 && Math.abs(j - a) !== N - 1)
      total += pairOmega(x, N, a, j)
    if (j !== a && j !== b && Math.abs(j - b) !== 1 && Math.abs(j - b) !== N - 1)
      total += pairOmega(x, N, b, j)
  }
  return total
}

export interface CoilEnergy {
  bending: number
  twist: number
  stretch: number
  contact: number
  total: number
}

const contactPairs = (N: number) => {
  const out: [number, number][] = []
  for (let i = 0; i < N; i++) for (let j = i + 3; j < N; j++) if (N - (j - i) >= 3) out.push([i, j])
  return out
}
const pairCache = new Map<number, [number, number][]>()
const pairsOf = (N: number) => {
  let p = pairCache.get(N)
  if (!p) pairCache.set(N, (p = contactPairs(N)))
  return p
}

/**
 * Closest points of segment i (xᵢ→xᵢ₊₁) and segment j: parameters s, t ∈ [0, 1], the vector
 * dv = P(s) − Q(t) and its length r (Ericson, Real-Time Collision Detection §5.1.9).
 */
function segmentGap(x: ArrayLike<number>, N: number, i: number, j: number) {
  const i2 = (i + 1) % N,
    j2 = (j + 1) % N
  const d1 = [0, 1, 2].map((k) => x[3 * i2 + k]! - x[3 * i + k]!)
  const d2 = [0, 1, 2].map((k) => x[3 * j2 + k]! - x[3 * j + k]!)
  const r0 = [0, 1, 2].map((k) => x[3 * i + k]! - x[3 * j + k]!)
  const dot = (u: number[], v: number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!
  const a = dot(d1, d1),
    e = dot(d2, d2),
    f = dot(d2, r0),
    c = dot(d1, r0),
    b = dot(d1, d2)
  const den = a * e - b * b
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  let s = den > 1e-12 ? clamp((b * f - c * e) / den) : 0
  let t = (b * s + f) / e
  if (t < 0) {
    t = 0
    s = clamp(-c / a)
  } else if (t > 1) {
    t = 1
    s = clamp((b - c) / a)
  }
  const dv = [0, 1, 2].map((k) => r0[k]! + s * d1[k]! - t * d2[k]!)
  return { s, t, dv, r: Math.hypot(dv[0]!, dv[1]!, dv[2]!) }
}

/** Closest approach (nm) between two non-neighbouring segments of the axis. */
export function minGapNm(s: CoilState): number {
  let m = Infinity
  for (const [i, j] of pairsOf(s.N)) m = Math.min(m, segmentGap(s.x, s.N, i, j).r)
  return m * s.b
}

export function energyOf(s: CoilState, wr = s.writhe): CoilEnergy {
  const { N, x, b } = s
  const lp = LP_NM / b,
    d = CONTACT_NM / b
  let bending = 0,
    stretch = 0,
    contact = 0
  for (let i = 0; i < N; i++) {
    const p = (i - 1 + N) % N,
      n = (i + 1) % N
    const ax = x[3 * i]! - x[3 * p]!,
      ay = x[3 * i + 1]! - x[3 * p + 1]!,
      az = x[3 * i + 2]! - x[3 * p + 2]!
    const bx = x[3 * n]! - x[3 * i]!,
      by = x[3 * n + 1]! - x[3 * i + 1]!,
      bz = x[3 * n + 2]! - x[3 * i + 2]!
    const la = Math.hypot(ax, ay, az),
      lb = Math.hypot(bx, by, bz)
    bending += lp * (1 - (ax * bx + ay * by + az * bz) / (la * lb))
    stretch += (K_STRETCH / 2) * (lb - 1) ** 2
  }
  for (const [i, j] of pairsOf(N)) {
    const r = segmentGap(x, N, i, j).r
    if (r < d) contact += (K_CONTACT / 2) * (d - r) ** 2
  }
  const twist = 2 * Math.PI ** 2 * (LT_NM / s.lengthNm) * (s.deltaLk - wr) ** 2
  return { bending, twist, stretch, contact, total: bending + twist + stretch + contact }
}

/** Forces (−∇E) on every vertex. */
function forces(s: CoilState, f: Float64Array): void {
  const { N, x, b } = s
  const lp = LP_NM / b,
    d = CONTACT_NM / b
  f.fill(0)
  // bending and stretching: analytic
  for (let i = 0; i < N; i++) {
    const p = (i - 1 + N) % N,
      n = (i + 1) % N
    const a = [x[3 * i]! - x[3 * p]!, x[3 * i + 1]! - x[3 * p + 1]!, x[3 * i + 2]! - x[3 * p + 2]!]
    const c = [x[3 * n]! - x[3 * i]!, x[3 * n + 1]! - x[3 * i + 1]!, x[3 * n + 2]! - x[3 * i + 2]!]
    const la = Math.hypot(a[0]!, a[1]!, a[2]!),
      lc = Math.hypot(c[0]!, c[1]!, c[2]!)
    const cosT = (a[0]! * c[0]! + a[1]! * c[1]! + a[2]! * c[2]!) / (la * lc)
    for (let k = 0; k < 3; k++) {
      // d(cos)/da and d(cos)/dc
      const dA = c[k]! / (la * lc) - (cosT * a[k]!) / (la * la)
      const dC = a[k]! / (la * lc) - (cosT * c[k]!) / (lc * lc)
      // E = lp (1 − cos); a = x_i − x_p, c = x_n − x_i
      f[3 * p + k]! -= lp * dA // dE/dx_p = −lp·dcos/da·(−1)
      f[3 * i + k]! += lp * (dA - dC)
      f[3 * n + k]! += lp * dC
      // stretching of segment i→n
      const g = K_STRETCH * (lc - 1) * (c[k]! / lc)
      f[3 * i + k]! += g
      f[3 * n + k]! -= g
    }
  }
  // contact between segments (closest points; s and t held fixed — exact at the minimum)
  for (const [i, j] of pairsOf(N)) {
    const g0 = segmentGap(x, N, i, j)
    if (g0.r >= d || g0.r === 0) continue
    const g = (K_CONTACT * (d - g0.r)) / g0.r
    const i2 = (i + 1) % N,
      j2 = (j + 1) % N
    for (let k = 0; k < 3; k++) {
      const push = g * g0.dv[k]!
      f[3 * i + k]! += push * (1 - g0.s)
      f[3 * i2 + k]! += push * g0.s
      f[3 * j + k]! -= push * (1 - g0.t)
      f[3 * j2 + k]! -= push * g0.t
    }
  }
  // twist: E_t = c (ΔLk − Wr)²  ⇒  −∂E/∂x = 2c (ΔLk − Wr) ∂Wr/∂x
  const ct = 2 * Math.PI ** 2 * (LT_NM / s.lengthNm)
  const pull = 2 * ct * (s.deltaLk - s.writhe)
  if (pull === 0) return
  const grad = writheGradient(s)
  for (let i = 0; i < 3 * N; i++) f[i]! += pull * grad[i]!
}

/** Steps between recomputations of ∂Wr/∂x (it changes slowly; the costliest part). */
export const WRITHE_GRADIENT_EVERY = 4

/** ∂Wr/∂x by central differences of the pairs touching each vertex (cached for a few steps). */
function writheGradient(s: CoilState): Float64Array {
  if (s.grad && s.steps - s.gradStep < WRITHE_GRADIENT_EVERY) return s.grad
  const { N, x } = s
  const g = s.grad ?? new Float64Array(3 * N)
  const h = 1e-5
  for (let k = 0; k < N; k++)
    for (let c = 0; c < 3; c++) {
      const idx = 3 * k + c
      const keep = x[idx]!
      x[idx] = keep + h
      const up = localOmega(x, N, k)
      x[idx] = keep - h
      const down = localOmega(x, N, k)
      x[idx] = keep
      g[idx] = (up - down) / (2 * h) / (2 * Math.PI)
    }
  s.grad = g
  s.gradStep = s.steps
  return g
}

const scratch = new Map<number, Float64Array>()

/**
 * Advance `count` FIRE steps (Bitzek et al. 2006: velocity-Verlet with a mixing toward the force
 * and an adaptive time step). Returns the state for chaining.
 */
export function relax(s: CoilState, count: number): CoilState {
  const n3 = 3 * s.N
  let f = scratch.get(n3)
  if (!f) scratch.set(n3, (f = new Float64Array(n3)))
  const keep = new Float64Array(n3)
  const DT_MAX = 0.04,
    N_MIN = 5,
    F_INC = 1.1,
    F_DEC = 0.5,
    ALPHA0 = 0.1,
    F_ALPHA = 0.99
  for (let step = 0; step < count; step++) {
    forces(s, f)
    let P = 0,
      vv = 0,
      ff = 0,
      fmax = 0
    for (let i = 0; i < n3; i++) {
      P += f[i]! * s.v[i]!
      vv += s.v[i]! ** 2
      ff += f[i]! ** 2
      fmax = Math.max(fmax, Math.abs(f[i]!))
    }
    s.maxForce = fmax
    const vn = Math.sqrt(vv),
      fn = Math.sqrt(ff) || 1
    for (let i = 0; i < n3; i++) s.v[i] = (1 - s.alpha) * s.v[i]! + (s.alpha * f[i]! * vn) / fn
    if (P > 0) {
      s.positive++
      if (s.positive > N_MIN) {
        s.dt = Math.min(s.dt * F_INC, DT_MAX)
        s.alpha *= F_ALPHA
      }
    } else {
      s.positive = 0
      s.dt *= F_DEC
      s.alpha = ALPHA0
      s.v.fill(0)
    }
    keep.set(s.x)
    for (let i = 0; i < n3; i++) {
      s.v[i]! += s.dt * f[i]!
      s.x[i]! += s.dt * s.v[i]!
    }
    const wr = writhe(s.x, s.N)
    if (Math.abs(wr - s.writhe) > 0.5) {
      // The duplex just passed through itself (Wr jumps by ±2 exactly there). Real DNA cannot
      // do that without a topoisomerase, so the step is undone and retried smaller.
      s.x.set(keep)
      s.v.fill(0)
      s.dt *= F_DEC
      s.rejected++
    } else s.writhe = wr
    s.steps++
  }
  s.energy = energyOf(s).total
  return s
}

/** Positions in nm, centred (for drawing). */
export function positionsNm(s: CoilState): Float32Array {
  const out = new Float32Array(3 * (s.N + 1))
  let cx = 0,
    cy = 0,
    cz = 0
  for (let i = 0; i < s.N; i++) {
    cx += s.x[3 * i]!
    cy += s.x[3 * i + 1]!
    cz += s.x[3 * i + 2]!
  }
  cx /= s.N
  cy /= s.N
  cz /= s.N
  for (let i = 0; i <= s.N; i++) {
    const k = i % s.N
    out[3 * i] = (s.x[3 * k]! - cx) * s.b
    out[3 * i + 1] = (s.x[3 * k + 1]! - cy) * s.b
    out[3 * i + 2] = (s.x[3 * k + 2]! - cz) * s.b
  }
  return out
}

/**
 * The two backbones drawn around the relaxed axis, so that their linking number is the ring's
 * integer Lk: the axis is smoothed (closed Catmull–Rom spline), a rotation-minimising frame is
 * carried along it, and the strands turn uniformly by Lk − Wr turns relative to that frame
 * (White: Lk = Tw + Wr), with the frame's holonomy taken into account so that they close.
 * `tubeScale` multiplies the 1 nm helix radius for visibility.
 */
export function duplexStrands(
  s: CoilState,
  lk: number,
  tubeScale: number,
  grooveDeg = 140,
): { axis: Float32Array; strands: [Float32Array, Float32Array] } {
  const P = positionsNm(s)
  const N = s.N
  const turns = Math.max(1, Math.abs(lk - s.writhe))
  const M = Math.max(16 * N, Math.ceil(turns * 18))
  // closed uniform cubic B-spline on the N vertices. It approximates rather than interpolates,
  // so its curvature stays bounded even at a hairpin tip, where the 8 nm chain may turn by
  // more than 90° in one joint and an interpolating spline would kink tighter than the 1 nm
  // backbone radius (the two drawn backbones would then pass through each other).
  const axis = splineAxis(P, N, M)
  const tangent = (m: number): [number, number, number] => {
    const n = (m + 1) % M,
      p = (m - 1 + M) % M
    const t = [
      axis[3 * n]! - axis[3 * p]!,
      axis[3 * n + 1]! - axis[3 * p + 1]!,
      axis[3 * n + 2]! - axis[3 * p + 2]!,
    ]
    const l = Math.hypot(t[0]!, t[1]!, t[2]!)
    return [t[0]! / l, t[1]! / l, t[2]! / l]
  }
  // rotation-minimising frame by successive projection
  const U = new Float64Array(3 * (M + 1))
  let t0 = tangent(0)
  let u = Math.abs(t0[2]) < 0.9 ? cross3(t0, [0, 0, 1]) : cross3(t0, [1, 0, 0])
  u = norm3(u)
  U.set(u, 0)
  for (let m = 1; m <= M; m++) {
    const t = tangent(m % M)
    const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]
    u = norm3([u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]])
    U.set(u, 3 * m)
  }
  t0 = tangent(0)
  const u0: V3 = [U[0]!, U[1]!, U[2]!]
  const uEnd: V3 = [U[3 * M]!, U[3 * M + 1]!, U[3 * M + 2]!]
  const w0 = cross3(t0, u0)
  const h = Math.atan2(dot3(uEnd, w0), dot3(uEnd, u0)) // holonomy: u0 → uEnd about t0
  // Twist needed to close Lk exactly: Lk = Tw + Wr of the curve actually drawn. The spline's
  // writhe differs slightly from the chain's, so measure it on a coarser copy of the spline.
  const wrDrawn = writhe(splineAxis(P, N, 4 * N), 4 * N)
  const k = Math.round((2 * Math.PI * (lk - wrDrawn) + h) / (2 * Math.PI))
  const thetaTotal = -h + 2 * Math.PI * k
  const a = 1.0 * tubeScale
  const off = (grooveDeg * Math.PI) / 180
  const s1 = new Float32Array(3 * (M + 1)),
    s2 = new Float32Array(3 * (M + 1)),
    ax = new Float32Array(3 * (M + 1))
  for (let m = 0; m <= M; m++) {
    const mm = m % M
    const t = tangent(mm)
    const um: V3 = [U[3 * m]!, U[3 * m + 1]!, U[3 * m + 2]!]
    const wm = cross3(t, um)
    const th = (thetaTotal * m) / M
    for (const [out, phase] of [
      [s1, th],
      [s2, th + off],
    ] as const) {
      const c = Math.cos(phase),
        sn = Math.sin(phase)
      for (let q = 0; q < 3; q++) out[3 * m + q] = axis[3 * mm + q]! + a * (c * um[q]! + sn * wm[q]!)
    }
    for (let q = 0; q < 3; q++) ax[3 * m + q] = axis[3 * mm + q]!
  }
  return { axis: ax, strands: [s1, s2] }
}

function splineAxis(P: ArrayLike<number>, N: number, M: number): Float64Array {
  const axis = new Float64Array(3 * M)
  for (let m = 0; m < M; m++) {
    const t = (m * N) / M
    const i = Math.floor(t),
      u = t - i
    const b0 = (1 - u) ** 3 / 6,
      b1 = (3 * u ** 3 - 6 * u * u + 4) / 6,
      b2 = (-3 * u ** 3 + 3 * u * u + 3 * u + 1) / 6,
      b3 = u ** 3 / 6
    const p0 = (i - 1 + N) % N,
      p1 = i % N,
      p2 = (i + 1) % N,
      p3 = (i + 2) % N
    for (let c = 0; c < 3; c++)
      axis[3 * m + c] = b0 * P[3 * p0 + c]! + b1 * P[3 * p1 + c]! + b2 * P[3 * p2 + c]! + b3 * P[3 * p3 + c]!
  }
  return axis
}

type V3 = [number, number, number]
const cross3 = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm3 = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2])
  return [a[0] / l, a[1] / l, a[2] / l]
}
