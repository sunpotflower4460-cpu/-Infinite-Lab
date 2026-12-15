/**
 * Vortices on a flat torus: two-dimensional Navier–Stokes in a doubly periodic square (leaving at
 * the right edge is coming back at the left, leaving at the top is coming back at the bottom — the
 * square glued into a torus).
 *
 *   ∂ω/∂t + u·∇ω = ν∇²ω,   ∇²ψ = −ω,   u = (∂ψ/∂y, −∂ψ/∂x)
 *
 * On a closed surface the vorticity must add up to zero (∫ω dA is the circulation round the
 * surface's boundary, and a torus has none), so every vortex comes with opposite vorticity
 * somewhere. Whether the two cancel or live on together is what this lets one measure: viscosity
 * removes circulation of one sign only where it meets the other sign, so the circulation of the
 * positive part, Γ+, falls only by cancellation.
 *
 * Numerics: pseudo-spectral (FFT) on N × N, 2/3 dealiasing, viscosity exactly by an integrating
 * factor, fourth-order Runge–Kutta for the advection. The domain is 2π × 2π.
 */

/**
 * 'pair': one + and one − vortex side by side (they travel together).
 * 'collide': two such pairs sent at each other.
 * 'many': a random field of small vortices of both signs, no pattern given (random phases in a
 * band of wavenumbers, from a fixed seed).
 */
export type PlaneSetup = 'pair' | 'collide' | 'many'

export interface PlaneOptions {
  setup: PlaneSetup
  /** distance between the two vortices of a pair, in units of the core radius */
  spacing?: number
  /** Gaussian core radius */
  core?: number
  /** circulation of each vortex */
  gamma?: number
  /** Reynolds number Γ/ν */
  reynolds?: number
  n?: number
  /** 'many': seed of the random phases */
  seed?: number
}

export interface PlaneVortex {
  x: number
  y: number
  sign: number
}

export interface PlaneState {
  o: Required<PlaneOptions>
  N: number
  t: number
  steps: number
  nu: number
  /** vorticity in Fourier space (re, im), row-major [ky][kx] */
  wr: Float64Array
  wi: Float64Array
  /** vorticity in physical space, kept in step with wr/wi */
  w: Float64Array
  /** tracked vortex centres */
  vortices: PlaneVortex[]
  /** for each tracked vortex, the index of its nearest opposite vortex, and how often that changed */
  partner: number[]
  exchanges: number
  /** times at which partners were exchanged */
  exchangeTimes: number[]
}

export const L = 2 * Math.PI

const fftCache = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>()

/** In-place radix-2 FFT of n points with stride; sign −1 forward, +1 inverse (unnormalised). */
export function fft1(
  re: Float64Array,
  im: Float64Array,
  off: number,
  stride: number,
  n: number,
  sign: number,
): void {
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
      sin[k] = Math.sin((2 * Math.PI * k) / n)
    }
    fftCache.set(n, (c = { cos, sin, rev }))
  }
  for (let i = 0; i < n; i++) {
    const j = c.rev[i]!
    if (j > i) {
      const a = off + i * stride,
        b = off + j * stride
      let t = re[a]!
      re[a] = re[b]!
      re[b] = t
      t = im[a]!
      im[a] = im[b]!
      im[b] = t
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2,
      step = n / size
    for (let st = 0; st < n; st += size)
      for (let k = 0; k < half; k++) {
        const wr = c.cos[k * step]!,
          wi = sign * c.sin[k * step]!
        const a = off + (st + k) * stride,
          b = off + (st + k + half) * stride
        const xr = re[b]! * wr - im[b]! * wi,
          xi = re[b]! * wi + im[b]! * wr
        re[b] = re[a]! - xr
        im[b] = im[a]! - xi
        re[a]! += xr
        im[a]! += xi
      }
  }
}

/** 2D FFT in place; inverse includes the 1/N² factor. */
function fft2(re: Float64Array, im: Float64Array, N: number, sign: number): void {
  for (let j = 0; j < N; j++) fft1(re, im, j * N, 1, N, sign)
  for (let i = 0; i < N; i++) fft1(re, im, i, N, N, sign)
  if (sign > 0) {
    const s = 1 / (N * N)
    for (let k = 0; k < N * N; k++) {
      re[k]! *= s
      im[k]! *= s
    }
  }
}

export const wave = (k: number, N: number) => (k <= N / 2 ? k : k - N)

export function newPlane(opts: PlaneOptions): PlaneState {
  const o: Required<PlaneOptions> = {
    spacing: 3,
    core: 0.3,
    gamma: 2 * Math.PI,
    reynolds: 4000,
    n: 128,
    seed: 1,
    ...opts,
  }
  const N = o.n
  const s: PlaneState = {
    o,
    N,
    t: 0,
    steps: 0,
    nu: o.gamma / o.reynolds,
    wr: new Float64Array(N * N),
    wi: new Float64Array(N * N),
    w: new Float64Array(N * N),
    vortices: [],
    partner: [],
    exchanges: 0,
    exchangeTimes: [],
  }
  const d = (o.spacing * o.core) / 2
  // each pair: + on one side, − on the other, so that it travels; 'collide' sends two pairs at each other
  const v: PlaneVortex[] =
    o.setup === 'many'
      ? []
      : o.setup === 'pair'
        ? [
            { x: Math.PI, y: Math.PI + d, sign: 1 },
            { x: Math.PI, y: Math.PI - d, sign: -1 },
          ]
        : [
            { x: Math.PI - 1.6, y: Math.PI + d, sign: 1 },
            { x: Math.PI - 1.6, y: Math.PI - d, sign: -1 },
            { x: Math.PI + 1.6, y: Math.PI + d, sign: -1 },
            { x: Math.PI + 1.6, y: Math.PI - d, sign: 1 },
          ]
  const peak = o.gamma / (Math.PI * o.core * o.core)
  if (o.setup === 'many') {
    manyVortices(s)
    return s
  }
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (i * L) / N,
        y = (j * L) / N
      let w = 0
      for (const p of v)
        for (const ox of [-L, 0, L])
          for (const oy of [-L, 0, L]) {
            const r2 = (x - p.x + ox) ** 2 + (y - p.y + oy) ** 2
            w += p.sign * peak * Math.exp(-r2 / (o.core * o.core))
          }
      s.wr[j * N + i] = w
    }
  // remove the mean (it is zero by construction, up to the cut-off tails)
  let mean = 0
  for (let k = 0; k < N * N; k++) mean += s.wr[k]!
  mean /= N * N
  for (let k = 0; k < N * N; k++) s.wr[k]! -= mean
  fft2(s.wr, s.wi, N, -1)
  dealias(s.wr, s.wi, N)
  toPhysical(s)
  s.vortices = v.map((p) => ({ ...p }))
  s.partner = nearestPartners(s.vortices)
  return s
}

/** A small deterministic random generator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Random vorticity with its energy in the band 5 ≤ |k| ≤ 9 and random phases; scaled so that the
 * r.m.s. vorticity equals that of the pair's (Γ/(πa²) peak, spread over the box). Its mean is zero
 * (no k = 0 mode), as it must be on a torus.
 */
function manyVortices(s: PlaneState): void {
  const N = s.N,
    rand = rng(s.o.seed)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const kx = wave(i, N),
        ky = wave(j, N),
        k = Math.hypot(kx, ky)
      if (k < 5 || k > 9) continue
      const amp = Math.sqrt(k) * Math.exp(-((k - 7) ** 2) / 4),
        ph = 2 * Math.PI * rand()
      s.wr[j * N + i] = amp * Math.cos(ph)
      s.wi[j * N + i] = amp * Math.sin(ph)
    }
  // make the field real: ω̂(−k) = conj ω̂(k)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * N + i,
        b = ((N - j) % N) * N + ((N - i) % N)
      if (b < a) continue
      if (a === b) {
        s.wi[a] = 0
        continue
      }
      s.wr[b] = s.wr[a]!
      s.wi[b] = -s.wi[a]!
    }
  dealias(s.wr, s.wi, N)
  toPhysical(s)
  let rms = 0
  for (let k = 0; k < N * N; k++) rms += s.w[k]! ** 2
  rms = Math.sqrt(rms / (N * N))
  const target = 8
  for (let k = 0; k < N * N; k++) {
    s.wr[k]! *= target / rms
    s.wi[k]! *= target / rms
    s.w[k]! *= target / rms
  }
  s.nu = (2 * Math.PI) / s.o.reynolds
}

function dealias(re: Float64Array, im: Float64Array, N: number): void {
  const kc = N / 3
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      if (Math.abs(wave(i, N)) > kc || Math.abs(wave(j, N)) > kc) {
        re[j * N + i] = 0
        im[j * N + i] = 0
      }
}

function toPhysical(s: PlaneState): void {
  const re = Float64Array.from(s.wr),
    im = Float64Array.from(s.wi)
  fft2(re, im, s.N, 1)
  s.w = re
}

/** −u·∇ω in Fourier space, for vorticity (ar, ai) in Fourier space. */
function advection(ar: Float64Array, ai: Float64Array, N: number): [Float64Array, Float64Array] {
  const n2 = N * N
  const ur = new Float64Array(n2),
    ui = new Float64Array(n2),
    vr = new Float64Array(n2),
    vi = new Float64Array(n2),
    xr = new Float64Array(n2),
    xi = new Float64Array(n2),
    yr = new Float64Array(n2),
    yi = new Float64Array(n2)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        kx = wave(i, N),
        ky = wave(j, N),
        k2 = kx * kx + ky * ky
      if (k2 === 0) continue
      // ψ̂ = ω̂/k², u = ∂ψ/∂y = i ky ψ̂, v = −∂ψ/∂x = −i kx ψ̂, ω_x = i kx ω̂, ω_y = i ky ω̂
      const pr = ar[k]! / k2,
        pi = ai[k]! / k2
      ur[k] = -ky * pi
      ui[k] = ky * pr
      vr[k] = kx * pi
      vi[k] = -kx * pr
      xr[k] = -kx * ai[k]!
      xi[k] = kx * ar[k]!
      yr[k] = -ky * ai[k]!
      yi[k] = ky * ar[k]!
    }
  fft2(ur, ui, N, 1)
  fft2(vr, vi, N, 1)
  fft2(xr, xi, N, 1)
  fft2(yr, yi, N, 1)
  const nr = new Float64Array(n2),
    ni = new Float64Array(n2)
  for (let k = 0; k < n2; k++) nr[k] = -(ur[k]! * xr[k]! + vr[k]! * yr[k]!)
  fft2(nr, ni, N, -1)
  dealias(nr, ni, N)
  return [nr, ni]
}

/** The largest speed, for the time step. */
function maxSpeed(s: PlaneState): number {
  const N = s.N,
    n2 = N * N
  const ur = new Float64Array(n2),
    ui = new Float64Array(n2),
    vr = new Float64Array(n2),
    vi = new Float64Array(n2)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        kx = wave(i, N),
        ky = wave(j, N),
        k2 = kx * kx + ky * ky
      if (k2 === 0) continue
      ur[k] = (-ky * s.wi[k]!) / k2
      ui[k] = (ky * s.wr[k]!) / k2
      vr[k] = (kx * s.wi[k]!) / k2
      vi[k] = (-kx * s.wr[k]!) / k2
    }
  fft2(ur, ui, N, 1)
  fft2(vr, vi, N, 1)
  let m = 1e-9
  for (let k = 0; k < n2; k++) m = Math.max(m, Math.hypot(ur[k]!, vr[k]!))
  return m
}

export function stepPlane(s: PlaneState, dt?: number): PlaneState {
  const N = s.N,
    n2 = N * N
  const h = dt ?? Math.min((0.8 * (L / N)) / maxSpeed(s), 0.05)
  const E = new Float64Array(n2),
    E2 = new Float64Array(n2)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const kx = wave(i, N),
        ky = wave(j, N),
        k2 = kx * kx + ky * ky
      E[j * N + i] = Math.exp(-s.nu * k2 * h)
      E2[j * N + i] = Math.exp(-0.5 * s.nu * k2 * h)
    }
  // integrating-factor RK4 (Lawson): viscosity exact, advection to fourth order. (Heun would be
  // unstable here: its stability region misses the imaginary axis, where advection lives.)
  const [k1r, k1i] = advection(s.wr, s.wi, N)
  const ar = new Float64Array(n2),
    ai = new Float64Array(n2)
  for (let k = 0; k < n2; k++) {
    ar[k] = E2[k]! * (s.wr[k]! + 0.5 * h * k1r[k]!)
    ai[k] = E2[k]! * (s.wi[k]! + 0.5 * h * k1i[k]!)
  }
  const [k2r, k2i] = advection(ar, ai, N)
  for (let k = 0; k < n2; k++) {
    ar[k] = E2[k]! * s.wr[k]! + 0.5 * h * k2r[k]!
    ai[k] = E2[k]! * s.wi[k]! + 0.5 * h * k2i[k]!
  }
  const [k3r, k3i] = advection(ar, ai, N)
  for (let k = 0; k < n2; k++) {
    ar[k] = E[k]! * s.wr[k]! + h * E2[k]! * k3r[k]!
    ai[k] = E[k]! * s.wi[k]! + h * E2[k]! * k3i[k]!
  }
  const [k4r, k4i] = advection(ar, ai, N)
  for (let k = 0; k < n2; k++) {
    s.wr[k] = E[k]! * s.wr[k]! + (h / 6) * (E[k]! * k1r[k]! + 2 * E2[k]! * (k2r[k]! + k3r[k]!) + k4r[k]!)
    s.wi[k] = E[k]! * s.wi[k]! + (h / 6) * (E[k]! * k1i[k]! + 2 * E2[k]! * (k2i[k]! + k3i[k]!) + k4i[k]!)
  }
  toPhysical(s)
  s.t += h
  s.steps++
  track(s)
  return s
}

/* ── following the vortices ─────────────────────────────────────────────────────────── */

const wrapD = (d: number) => d - L * Math.round(d / L)

function nearestPartners(v: PlaneVortex[]): number[] {
  return v.map((p) => {
    let best = -1,
      bd = Infinity
    v.forEach((q, j) => {
      if (q.sign === p.sign) return
      const d = Math.hypot(wrapD(q.x - p.x), wrapD(q.y - p.y))
      if (d < bd) {
        bd = d
        best = j
      }
    })
    return best
  })
}

/** Move each tracked centre to the extremum of its own sign near where it was. */
function track(s: PlaneState): void {
  const N = s.N,
    h = L / N,
    R = Math.ceil(0.5 / h)
  for (const p of s.vortices) {
    const ci = Math.round(p.x / h),
      cj = Math.round(p.y / h)
    let best = -Infinity,
      bi = ci,
      bj = cj
    for (let dj = -R; dj <= R; dj++)
      for (let di = -R; di <= R; di++) {
        const i = (((ci + di) % N) + N) % N,
          j = (((cj + dj) % N) + N) % N
        const v = p.sign * s.w[j * N + i]!
        if (v > best) {
          best = v
          bi = ci + di
          bj = cj + dj
        }
      }
    // sub-grid: parabola through the neighbours
    const at = (i: number, j: number) => p.sign * s.w[(((j % N) + N) % N) * N + (((i % N) + N) % N)]!
    const fx = (a: number, b: number, c: number) =>
      a - 2 * b + c < 0 ? (0.5 * (a - c)) / (a - 2 * b + c) : 0
    const x = (bi + fx(at(bi - 1, bj), at(bi, bj), at(bi + 1, bj))) * h,
      y = (bj + fx(at(bi, bj - 1), at(bi, bj), at(bi, bj + 1))) * h
    p.x = ((x % L) + L) % L
    p.y = ((y % L) + L) % L
  }
  const now = nearestPartners(s.vortices)
  if (now.some((q, i) => q !== s.partner[i])) {
    s.exchanges++
    s.exchangeTimes.push(s.t)
  }
  s.partner = now
}

/* ── measuring ──────────────────────────────────────────────────────────────────────── */

export interface PlaneReading {
  /** circulation of the positive part (equal and opposite to the negative part's) */
  gammaPlus: number
  /** kinetic energy ½∫|u|² dA */
  energy: number
  /** enstrophy ½∫ω² dA */
  enstrophy: number
  /** ∫ω dA: zero on a torus */
  total: number
  /** vortices: local extrema stronger than a quarter of the strongest, of each sign */
  countPlus: number
  countMinus: number
  /** share of the energy in the largest pattern the torus allows (|k| = 1) */
  largest: number
}

export function readPlane(s: PlaneState): PlaneReading {
  const N = s.N,
    dA = (L / N) ** 2
  let gp = 0,
    total = 0,
    ens = 0
  for (let k = 0; k < N * N; k++) {
    const w = s.w[k]!
    if (w > 0) gp += w * dA
    total += w * dA
    ens += 0.5 * w * w * dA
  }
  // energy from the spectrum: ½ Σ |ω̂|²/k² · (L²/N⁴)
  let en = 0
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const kx = wave(i, N),
        ky = wave(j, N),
        k2 = kx * kx + ky * ky
      if (k2 === 0) continue
      const k = j * N + i
      en += (s.wr[k]! ** 2 + s.wi[k]! ** 2) / k2
    }
  en *= (0.5 * L * L) / (N * N * N * N)
  let big = 0
  for (const [i, j] of [
    [1, 0],
    [N - 1, 0],
    [0, 1],
    [0, N - 1],
  ] as const) {
    const k = j * N + i
    big += s.wr[k]! ** 2 + s.wi[k]! ** 2
  }
  big *= (0.5 * L * L) / (N * N * N * N)
  let wmax = 0
  for (let k = 0; k < N * N; k++) wmax = Math.max(wmax, Math.abs(s.w[k]!))
  let cp = 0,
    cm = 0
  const at = (i: number, j: number) => s.w[(((j % N) + N) % N) * N + (((i % N) + N) % N)]!
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const w = at(i, j)
      if (Math.abs(w) < 0.25 * wmax) continue
      let ext = true
      for (let dj = -1; dj <= 1 && ext; dj++)
        for (let di = -1; di <= 1; di++)
          if ((di || dj) && Math.sign(w) * at(i + di, j + dj) > Math.abs(w)) {
            ext = false
            break
          }
      if (ext) {
        if (w > 0) cp++
        else cm++
      }
    }
  return {
    gammaPlus: gp,
    energy: en,
    enstrophy: ens,
    total,
    countPlus: cp,
    countMinus: cm,
    largest: big / en,
  }
}
