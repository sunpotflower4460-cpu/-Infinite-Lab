/**
 * Swirling vortex rings: axisymmetric Navier–Stokes with swirl, on a grid.
 *
 * Fields on nodes (r_i = i·dr, z_j = z₀ + j·dz):
 *   η = ω_θ / r      (azimuthal vorticity over r — the vortex ring itself)
 *   C = r·u_θ        (swirl: angular momentum per unit mass about the axis)
 *   ψ                (Stokes stream function; u_r = −ψ_z / r, u_z = ψ_r / r)
 * Equations (Batchelor §7.?, exact for axisymmetric flow with swirl):
 *   Dη/Dt = (1/r⁴)·∂(C²)/∂z + ν(η_rr + 3η_r/r + η_zz)     — swirl that varies along z tilts
 *                                                               vortex lines into new ω_θ
 *   DC/Dt = ν(C_rr − C_r/r + C_zz)                          — C is carried with the fluid
 *   ψ_rr − ψ_r/r + ψ_zz = −r²·η
 * With swirl the vortex lines are no longer circles round the axis: they wind round the ring's
 * core as helices on nested tori (ω_r = −C_z / r, ω_z = C_r / r, ω_θ = r·η).
 *
 * Numerics: ψ by a sine transform in z and a tridiagonal solve in r (exact for the discrete
 * operator); advection semi-Lagrangian with monotone cubic interpolation; source and viscosity
 * explicit. Walls of the box are free-slip (ψ = 0, η = 0, C = 0). Units: ring radius 1,
 * circulation 1.
 */

export type SwirlPairing = 'single' | 'mirror' | 'counter'

export interface SwirlOptions {
  /**
   * 'single': one ring. 'mirror': two rings facing each other, the mirror image through z = 0
   * (opposite travel, the same swirl direction, opposite handedness of vortex lines).
   * 'counter': two rings facing each other, the second turned by 180° about a diameter
   * (opposite travel, opposite swirl, the same handedness).
   */
  pairing: SwirlPairing
  /** Swirl: peak u_θ in the core over the core's peak poloidal speed Γ/(2πa)·0.64. */
  swirl: number
  /** Gaussian core radius a. */
  core?: number
  /** Distance between the two rings (pairs). */
  gap?: number
  /** Circulation Reynolds number Γ/ν. */
  reynolds?: number
  nr?: number
  /** a power of two (the sine transform runs on an FFT of 2·nz) */
  nz?: number
}

export interface SwirlState {
  o: Required<SwirlOptions>
  NR: number
  NZ: number
  dr: number
  dz: number
  z0: number
  t: number
  steps: number
  nu: number
  eta: Float64Array
  C: Float64Array
  psi: Float64Array
  ur: Float64Array
  uz: Float64Array
  /** tracers: r, z, θ, which ring (0/1) */
  tr: Float64Array
  tz: Float64Array
  tth: Float64Array
  tring: Uint8Array
}

const RMAX = 3

export function newSwirl(opts: SwirlOptions): SwirlState {
  const o: Required<SwirlOptions> = {
    core: 0.2,
    gap: 3,
    reynolds: 2000,
    nr: 96,
    nz: 256,
    ...opts,
  }
  const NR = o.nr,
    NZ = o.nz
  const span = o.pairing === 'single' ? 10 : 8
  const z0 = o.pairing === 'single' ? -2 : -span / 2
  const dr = RMAX / NR,
    dz = span / NZ
  const n = (NR + 1) * (NZ + 1)
  const s: SwirlState = {
    o,
    NR,
    NZ,
    dr,
    dz,
    z0,
    t: 0,
    steps: 0,
    nu: 1 / o.reynolds,
    eta: new Float64Array(n),
    C: new Float64Array(n),
    psi: new Float64Array(n),
    ur: new Float64Array(n),
    uz: new Float64Array(n),
    tr: new Float64Array(0),
    tz: new Float64Array(0),
    tth: new Float64Array(0),
    tring: new Uint8Array(0),
  }
  const a = o.core
  // ring k: centre (1, zc), circulation sign g (travel direction), swirl sign w
  const rings: { zc: number; g: number; w: number }[] =
    o.pairing === 'single'
      ? [{ zc: 0, g: 1, w: 1 }]
      : [
          { zc: -o.gap / 2, g: 1, w: 1 },
          { zc: o.gap / 2, g: -1, w: o.pairing === 'mirror' ? 1 : -1 },
        ]
  const omegaPeak = 1 / (Math.PI * a * a) // Gaussian core of circulation 1
  const uPoloidal = 0.638 / (2 * Math.PI * a) // peak speed round a Gaussian core
  for (let j = 0; j <= NZ; j++)
    for (let i = 0; i <= NR; i++) {
      const r = i * dr,
        z = z0 + j * dz
      let eta = 0,
        C = 0
      for (const R of rings) {
        const rho2 = (r - 1) ** 2 + (z - R.zc) ** 2
        const f = Math.exp(-rho2 / (a * a))
        eta += (R.g * omegaPeak * f) / Math.max(r, dr / 2)
        // swirl confined to the core: u_θ = w·S·u_pol·f, so C = r·u_θ
        C += R.w * o.swirl * uPoloidal * f * r
      }
      s.eta[j * (NR + 1) + i] = i === 0 ? 0 : eta
      s.C[j * (NR + 1) + i] = C
    }
  fixBoundaries(s)
  solvePsi(s)
  velocities(s)
  // tracers ("dye"): a disc round each core out to 1.6 a, all in one half-plane through the axis
  // (gold at θ = 0, blue at θ = π), so that turning round the axis shows as the dye moving
  const tr: number[] = [],
    tz: number[] = [],
    tth: number[] = [],
    tring: number[] = []
  rings.forEach((R, k) => {
    for (let i = 1; i <= 7; i++)
      for (let j = 0; j < 6 * i; j++) {
        const rho = (i / 7) * 1.6 * a,
          ph = (2 * Math.PI * j) / (6 * i)
        tr.push(1 + rho * Math.cos(ph))
        tz.push(R.zc + rho * Math.sin(ph))
        tth.push(k * Math.PI)
        tring.push(k)
      }
  })
  s.tr = Float64Array.from(tr)
  s.tz = Float64Array.from(tz)
  s.tth = Float64Array.from(tth)
  s.tring = Uint8Array.from(tring)
  return s
}

const idx = (s: SwirlState, i: number, j: number) => j * (s.NR + 1) + i

function fixBoundaries(s: SwirlState): void {
  const { NR, NZ } = s
  for (let j = 0; j <= NZ; j++) {
    const k0 = idx(s, 0, j)
    s.eta[k0] = (4 * s.eta[k0 + 1]! - s.eta[k0 + 2]!) / 3 // η even in r: zero slope on the axis
    s.C[k0] = 0
    s.eta[idx(s, NR, j)] = 0
    s.C[idx(s, NR, j)] = 0
  }
  for (let i = 0; i <= NR; i++) {
    s.eta[idx(s, i, 0)] = 0
    s.C[idx(s, i, 0)] = 0
    s.eta[idx(s, i, NZ)] = 0
    s.C[idx(s, i, NZ)] = 0
  }
}

/* ── Poisson solve: sine transform in z, tridiagonal in r ─────────────────────────────── */

const fftCache = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>()

function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length
  let c = fftCache.get(n)
  if (!c) {
    const bits = Math.log2(n)
    const rev = new Uint32Array(n)
    for (let i = 0; i < n; i++) {
      let x = i,
        y = 0
      for (let b = 0; b < bits; b++) {
        y = (y << 1) | (x & 1)
        x >>= 1
      }
      rev[i] = y
    }
    const cos = new Float64Array(n / 2),
      sin = new Float64Array(n / 2)
    for (let k = 0; k < n / 2; k++) {
      cos[k] = Math.cos((2 * Math.PI * k) / n)
      sin[k] = -Math.sin((2 * Math.PI * k) / n)
    }
    fftCache.set(n, (c = { cos, sin, rev }))
  }
  for (let i = 0; i < n; i++) {
    const j = c.rev[i]!
    if (j > i) {
      let t = re[i]!
      re[i] = re[j]!
      re[j] = t
      t = im[i]!
      im[i] = im[j]!
      im[j] = t
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2,
      step = n / size
    for (let st = 0; st < n; st += size)
      for (let k = 0; k < half; k++) {
        const wr = c.cos[k * step]!,
          wi = c.sin[k * step]!
        const a = st + k,
          b = a + half
        const xr = re[b]! * wr - im[b]! * wi,
          xi = re[b]! * wi + im[b]! * wr
        re[b] = re[a]! - xr
        im[b] = im[a]! - xi
        re[a]! += xr
        im[a]! += xi
      }
  }
}

/** DST-I of x[1..N−1] (x[0] = x[N] = 0) in place: X_k = Σ x_j sin(π j k / N). */
function dst(x: Float64Array, N: number, re: Float64Array, im: Float64Array): void {
  re.fill(0)
  im.fill(0)
  for (let j = 1; j < N; j++) {
    re[j] = x[j]!
    re[2 * N - j] = -x[j]!
  }
  fft(re, im)
  for (let k = 1; k < N; k++) x[k] = -im[k]! / 2
}

export function solvePsi(s: SwirlState): void {
  const { NR, NZ, dr, dz } = s
  const re = new Float64Array(2 * NZ),
    im = new Float64Array(2 * NZ)
  const F = new Float64Array((NR + 1) * (NZ + 1)) // F[k*(NR+1)+i]
  const col = new Float64Array(NZ + 1)
  for (let i = 1; i < NR; i++) {
    const r = i * dr
    for (let j = 1; j < NZ; j++) col[j] = -r * r * s.eta[idx(s, i, j)]!
    dst(col, NZ, re, im)
    for (let k = 1; k < NZ; k++) F[k * (NR + 1) + i] = col[k]!
  }
  const cp = new Float64Array(NR + 1),
    dp = new Float64Array(NR + 1)
  for (let k = 1; k < NZ; k++) {
    const lam = (2 * (Math.cos((Math.PI * k) / NZ) - 1)) / (dz * dz)
    // Thomas: a ψ_{i−1} + b ψ_i + c ψ_{i+1} = F, ψ_0 = ψ_NR = 0
    for (let i = 1; i < NR; i++) {
      const r = i * dr
      const a = 1 / (dr * dr) + 1 / (2 * r * dr),
        b = -2 / (dr * dr) + lam,
        c = 1 / (dr * dr) - 1 / (2 * r * dr)
      const f = F[k * (NR + 1) + i]!
      if (i === 1) {
        cp[i] = c / b
        dp[i] = f / b
      } else {
        const m = b - a * cp[i - 1]!
        cp[i] = c / m
        dp[i] = (f - a * dp[i - 1]!) / m
      }
    }
    F[k * (NR + 1) + NR - 1] = dp[NR - 1]!
    for (let i = NR - 2; i >= 1; i--) F[k * (NR + 1) + i] = dp[i]! - cp[i]! * F[k * (NR + 1) + i + 1]!
  }
  s.psi.fill(0)
  for (let i = 1; i < NR; i++) {
    for (let k = 1; k < NZ; k++) col[k] = F[k * (NR + 1) + i]!
    dst(col, NZ, re, im)
    for (let j = 1; j < NZ; j++) s.psi[idx(s, i, j)] = (2 / NZ) * col[j]!
  }
}

export function velocities(s: SwirlState): void {
  const { NR, NZ, dr, dz } = s
  s.ur.fill(0)
  s.uz.fill(0)
  for (let j = 1; j < NZ; j++) {
    s.uz[idx(s, 0, j)] = (2 * s.psi[idx(s, 1, j)]!) / (dr * dr)
    for (let i = 1; i < NR; i++) {
      const r = i * dr,
        k = idx(s, i, j)
      s.ur[k] = -(s.psi[k + NR + 1]! - s.psi[k - NR - 1]!) / (2 * dz) / r
      s.uz[k] = (s.psi[k + 1]! - s.psi[k - 1]!) / (2 * dr) / r
    }
  }
}

/* ── interpolation ──────────────────────────────────────────────────────────────────── */

/** Bilinear value of a node field at (r, z), r reflected through the axis. */
export function sample(s: SwirlState, f: Float64Array, r: number, z: number): number {
  const x = Math.min(Math.abs(r) / s.dr, s.NR - 1e-9),
    y = Math.min(Math.max((z - s.z0) / s.dz, 0), s.NZ - 1e-9)
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j
  const k = idx(s, i, j)
  return (
    (1 - u) * (1 - v) * f[k]! +
    u * (1 - v) * f[k + 1]! +
    (1 - u) * v * f[k + s.NR + 1]! +
    u * v * f[k + s.NR + 2]!
  )
}

/** Monotone bicubic (Catmull–Rom, clamped to the 4 surrounding nodes) for advection. */
function cubic(s: SwirlState, f: Float64Array, r: number, z: number): number {
  const x = Math.min(Math.abs(r) / s.dr, s.NR - 1e-9),
    y = Math.min(Math.max((z - s.z0) / s.dz, 0), s.NZ - 1e-9)
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j
  const w = (t: number): [number, number, number, number] => [
    ((-t + 2) * t - 1) * t * 0.5,
    ((3 * t - 5) * t * t + 2) * 0.5,
    ((-3 * t + 4) * t + 1) * t * 0.5,
    (t - 1) * t * t * 0.5,
  ]
  const wu = w(u),
    wv = w(v)
  let val = 0
  for (let b = 0; b < 4; b++) {
    const jj = Math.min(Math.max(j - 1 + b, 0), s.NZ)
    for (let a = 0; a < 4; a++) {
      const ii = Math.abs(i - 1 + a) > s.NR ? s.NR : Math.abs(i - 1 + a) // reflect through the axis
      val += wu[a]! * wv[b]! * f[idx(s, ii, jj)]!
    }
  }
  const k = idx(s, i, j)
  const c = [f[k]!, f[k + 1]!, f[k + s.NR + 1]!, f[k + s.NR + 2]!]
  return Math.min(Math.max(val, Math.min(...c)), Math.max(...c))
}

/* ── time step ──────────────────────────────────────────────────────────────────────── */

export function stableDt(s: SwirlState): number {
  let umax = 1e-6
  for (let k = 0; k < s.ur.length; k++) umax = Math.max(umax, Math.hypot(s.ur[k]!, s.uz[k]!))
  const h = Math.min(s.dr, s.dz)
  return Math.min((0.8 * h) / umax, (0.2 * h * h) / s.nu, 0.05)
}

export function stepSwirl(s: SwirlState, dt = stableDt(s)): SwirlState {
  const { NR, NZ, dr, dz, nu } = s
  const eta = new Float64Array(s.eta.length),
    C = new Float64Array(s.C.length)
  // semi-Lagrangian: departure point by a midpoint backtrace
  for (let j = 1; j < NZ; j++)
    for (let i = 0; i < NR; i++) {
      const r = i * dr,
        z = s.z0 + j * dz,
        k = idx(s, i, j)
      const rm = r - 0.5 * dt * s.ur[k]!,
        zm = z - 0.5 * dt * s.uz[k]!
      const rd = r - dt * sample(s, s.ur, rm, zm) * Math.sign(rm || 1),
        zd = z - dt * sample(s, s.uz, rm, zm)
      eta[k] = cubic(s, s.eta, rd, zd)
      C[k] = cubic(s, s.C, rd, zd)
    }
  // swirl source and viscosity (explicit, on the advected fields)
  const e2 = new Float64Array(eta.length),
    c2 = new Float64Array(C.length)
  for (let j = 1; j < NZ; j++)
    for (let i = 1; i < NR; i++) {
      const r = i * dr,
        k = idx(s, i, j)
      const Cz2 = (C[k + NR + 1]! ** 2 - C[k - NR - 1]! ** 2) / (2 * dz)
      const er = (eta[k + 1]! - eta[k - 1]!) / (2 * dr)
      const err = (eta[k + 1]! - 2 * eta[k]! + eta[k - 1]!) / (dr * dr)
      const ezz = (eta[k + NR + 1]! - 2 * eta[k]! + eta[k - NR - 1]!) / (dz * dz)
      e2[k] = eta[k]! + dt * (Cz2 / r ** 4 + nu * (err + (3 * er) / r + ezz))
      const cr = (C[k + 1]! - C[k - 1]!) / (2 * dr)
      const crr = (C[k + 1]! - 2 * C[k]! + C[k - 1]!) / (dr * dr)
      const czz = (C[k + NR + 1]! - 2 * C[k]! + C[k - NR - 1]!) / (dz * dz)
      c2[k] = C[k]! + dt * nu * (crr - cr / r + czz)
    }
  s.eta = e2
  s.C = c2
  fixBoundaries(s)
  if (s.o.pairing !== 'single') symmetrise(s)
  // tracers: RK2 in (r, z) with the old velocity field, θ from the swirl
  for (let p = 0; p < s.tr.length; p++) {
    const r = s.tr[p]!,
      z = s.tz[p]!
    const vr = sample(s, s.ur, r, z),
      vz = sample(s, s.uz, r, z)
    const rm = Math.abs(r + 0.5 * dt * vr),
      zm = z + 0.5 * dt * vz
    s.tr[p] = Math.abs(r + dt * sample(s, s.ur, rm, zm))
    s.tz[p] = z + dt * sample(s, s.uz, rm, zm)
    const Cm = sample(s, s.C, rm, zm)
    s.tth[p]! += (dt * Cm) / Math.max(rm * rm, 1e-4)
  }
  solvePsi(s)
  velocities(s)
  s.t += dt
  s.steps++
  return s
}

/**
 * Both pairings start symmetric under z → −z (mirror: η odd, C even; counter: η odd, C odd) and
 * the equations keep that symmetry; enforcing it each step only removes round-off.
 */
function symmetrise(s: SwirlState): void {
  const { NR, NZ } = s
  const cSign = s.o.pairing === 'mirror' ? 1 : -1
  for (let j = 0; j <= NZ / 2; j++)
    for (let i = 0; i <= NR; i++) {
      const a = idx(s, i, j),
        b = idx(s, i, NZ - j)
      const e = 0.5 * (s.eta[a]! - s.eta[b]!)
      s.eta[a] = e
      s.eta[b] = -e
      const c = 0.5 * (s.C[a]! + cSign * s.C[b]!)
      s.C[a] = c
      s.C[b] = cSign * c
    }
}

/* ── measuring ──────────────────────────────────────────────────────────────────────── */

export interface SwirlReading {
  /** ring cores (where |ω_θ| peaks, in z < 0 and z > 0 for pairs) and their circulations */
  rings: { r: number; z: number; gamma: number }[]
  /** helicity ∫u·ω dV = 4π ∫ C·η r dr dz, for each half (z < 0, z > 0) and in total */
  helicity: [number, number, number]
  /** kinetic energy ½∫|u|² dV */
  energy: number
  /** angular momentum about the axis ∫ C dV */
  angular: number
}

export function readSwirl(s: SwirlState): SwirlReading {
  const { NR, NZ, dr, dz } = s
  const peak = [
    { k: -1, w: 0, gamma: 0 },
    { k: -1, w: 0, gamma: 0 },
  ]
  let hLow = 0,
    hHigh = 0,
    energy = 0,
    angular = 0
  const mid = s.o.pairing === 'single' ? Infinity : 0
  for (let j = 1; j < NZ; j++)
    for (let i = 1; i < NR; i++) {
      const r = i * dr,
        z = s.z0 + j * dz,
        k = idx(s, i, j)
      const vol = 2 * Math.PI * r * dr * dz
      const w = r * s.eta[k]! // ω_θ
      const P = peak[z < mid ? 0 : 1]!
      P.gamma += w * dr * dz
      if (Math.abs(w) > P.w) {
        P.w = Math.abs(w)
        P.k = k
      }
      const h = 2 * (s.C[k]! / r) * w * vol // 2 u_θ ω_θ
      if (z < mid) hLow += h
      else hHigh += h
      energy += 0.5 * (s.ur[k]! ** 2 + s.uz[k]! ** 2 + (s.C[k]! / r) ** 2) * vol
      angular += s.C[k]! * vol
    }
  // the core is where |ω_θ| peaks, refined by a parabola through the neighbours in r and in z
  const w = (k: number) => Math.abs(s.eta[k]! * (k % (NR + 1)) * dr)
  const vertex = (a: number, b: number, c: number) =>
    a - 2 * b + c < 0 ? (0.5 * (a - c)) / (a - 2 * b + c) : 0
  const rings = peak
    .filter((P) => P.k >= 0 && Math.abs(P.gamma) > 1e-9)
    .map((P) => {
      const i = P.k % (NR + 1),
        j = (P.k - i) / (NR + 1)
      const di = i > 0 && i < NR ? vertex(w(P.k - 1), w(P.k), w(P.k + 1)) : 0
      const dj = j > 0 && j < NZ ? vertex(w(P.k - NR - 1), w(P.k), w(P.k + NR + 1)) : 0
      return { r: (i + di) * dr, z: s.z0 + (j + dj) * dz, gamma: P.gamma }
    })
  return { rings, helicity: [hLow, hHigh, hLow + hHigh], energy, angular }
}

/**
 * One vortex line, started beside the core (at distance `offset`, angle `phi` round it from the
 * outward direction) and followed in 3D for `turns` turns round the core
 * (or until it leaves the core). The line lies on a torus round the core; `twist` is how far it
 * goes round the axis, in turns, per turn round the core, signed so that its sign is the sign of
 * the helicity (+ right-handed, − left-handed). Like the ratio of the two arms in Sync, it is the
 * winding number of a curve on a torus. Without swirl the lines are circles round the axis and
 * never go round the core: twist is then Infinity. The walk stops after `turns` turns round the
 * core or `axisTurns` turns round the axis, whichever comes first.
 */
export function vortexLine(
  s: SwirlState,
  core: { r: number; z: number },
  offset: number,
  theta0 = 0,
  turns = 1,
  axisTurns = Infinity,
  phi = 0,
): { points: number[]; twist: number } {
  const pts: number[] = []
  let r = core.r + offset * Math.cos(phi),
    z = core.z + offset * Math.sin(phi),
    th = theta0
  let poloidal = 0,
    last = Math.atan2(z - core.z, r - core.r)
  const ds = 0.5 * Math.min(s.dr, s.dz)
  const field = (rr: number, zz: number) => {
    const Cr = (sample(s, s.C, rr + s.dr, zz) - sample(s, s.C, rr - s.dr, zz)) / (2 * s.dr)
    const Cz = (sample(s, s.C, rr, zz + s.dz) - sample(s, s.C, rr, zz - s.dz)) / (2 * s.dz)
    const wr = -Cz / rr,
      wz = Cr / rr,
      wt = rr * sample(s, s.eta, rr, zz)
    const n = Math.hypot(wr, wz, wt) || 1
    return [wr / n, wz / n, wt / n] as const
  }
  // follow ω in the direction that makes the line go round the axis the positive way
  const dir = Math.sign(field(r, z)[2]) || 1
  for (
    let it = 0;
    it < 40000 && Math.abs(poloidal) < 2 * Math.PI * turns && Math.abs(th - theta0) < 2 * Math.PI * axisTurns;
    it++
  ) {
    if (it % 2 === 0) pts.push(r * Math.cos(th), r * Math.sin(th), z)
    const [a1, b1] = field(r, z)
    const [a2, b2, c2] = field(r + 0.5 * dir * ds * a1, z + 0.5 * dir * ds * b1)
    r += dir * ds * a2
    z += dir * ds * b2
    th += (dir * ds * c2) / r
    const ang = Math.atan2(z - core.z, r - core.r)
    let d = ang - last
    if (d > Math.PI) d -= 2 * Math.PI
    if (d < -Math.PI) d += 2 * Math.PI
    poloidal += d
    last = ang
    if (Math.hypot(r - core.r, z - core.z) > 4 * s.o.core + 2 * offset) break
  }
  pts.push(r * Math.cos(th), r * Math.sin(th), z)
  // going round the axis the + way (θ increasing), a poloidal turn in the −(r→z) sense is right-handed
  const twist = Math.abs(poloidal) > 0.05 ? -(th - theta0) / poloidal : Infinity
  return { points: pts, twist }
}

/** A ring's core as it shows in the cut through the axis, on one side of the axis. */
export interface CutCore {
  /** screen position: x across (the axis at 0, right is θ = 0), z up */
  x: number
  z: number
  /** +1 if the flow round this core turns anticlockwise on the screen, −1 clockwise */
  spin: number
  /** +1 if the flow round the axis comes out of the screen here, −1 into it, 0 without swirl */
  across: number
}

/**
 * The cut through the axis meets every ring twice, once on each side of the axis. Seen from one
 * side of that plane, the same ring turns the other way on the other side, and its swirl comes out
 * of the screen on one side and goes in on the other. The screen's right is θ = 0 and its normal
 * (towards the viewer) is −ŷ, so a vector along ê_θ shows as −side out of the screen.
 */
export function cutCores(s: SwirlState, reading: SwirlReading): CutCore[] {
  const out: CutCore[] = []
  for (const c of reading.rings) {
    const wTheta = c.r * sample(s, s.eta, c.r, c.z)
    const uTheta = sample(s, s.C, c.r, c.z) / c.r
    const swirlSign = Math.abs(uTheta) > 1e-6 ? Math.sign(uTheta) : 0
    for (const side of [-1, 1])
      out.push({
        x: side * c.r,
        z: c.z,
        spin: -side * Math.sign(wTheta),
        across: swirlSign === 0 ? 0 : -side * swirlSign,
      })
  }
  return out
}
