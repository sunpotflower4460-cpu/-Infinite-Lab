/**
 * Vortices in a three-dimensional torus: Navier–Stokes in a triply periodic cube (leaving through
 * any face is coming back through the opposite one — the cube glued into a 3-torus, the
 * three-dimensional version of the flat torus of `plane.ts`).
 *
 *   ∂u/∂t = u × ω − ∇(p + |u|²/2) + ν∇²u,   ∇·u = 0,   ω = ∇ × u
 *
 * In three dimensions vorticity is an arrow, and two things can be + or −:
 *   - a component of it, e.g. ω_z (turning anticlockwise or clockwise seen from above). As on the
 *     flat torus its total is forced to zero: ∫ω dV = 0 on a closed space.
 *   - the handedness, the sign of the helicity density h = u·ω (the flow screws right-handed where
 *     it moves along its own turning axis, left-handed where it moves against it). Nothing forces
 *     the total helicity to zero; without viscosity it is conserved.
 *
 * Numerics: pseudo-spectral (FFT) on N³, 2/3 dealiasing, viscosity exactly by an integrating
 * factor, fourth-order Runge–Kutta (Lawson) for the rest, as in `plane.ts`. Velocity units: the
 * starting r.m.s. speed is 1; the cube is 2π on a side; ν = 1/Re.
 */
import { fft1, L, rng, wave } from './plane'

/**
 * 'columns': the flat torus's random start, stretched along z (straight vortex columns, a purely
 * two-dimensional flow), plus a very small fully three-dimensional disturbance — does the
 * two-dimensional result survive when the flow is free to leave the plane?
 * 'random': a fully three-dimensional random start, with no preferred direction.
 */
export type BoxSetup = 'columns' | 'random'

export interface BoxOptions {
  setup: BoxSetup
  n?: number
  /** ν = 1/Re */
  reynolds?: number
  seed?: number
  /** the starting energy sits in lo ≤ |k| ≤ hi */
  lo?: number
  hi?: number
  /** 'columns': r.m.s. speed of the three-dimensional disturbance, relative */
  noise?: number
}

export interface BoxState {
  o: Required<BoxOptions>
  N: number
  t: number
  steps: number
  nu: number
  /** velocity in Fourier space, three components, index (kz·N + ky)·N + kx */
  ur: Float64Array[]
  ui: Float64Array[]
  /** velocity and vorticity in physical space, kept in step with ur/ui */
  u: Float64Array[]
  w: Float64Array[]
}

/* ── transforms ─────────────────────────────────────────────────────────────────────── */

/** 3D FFT in place; the inverse includes the 1/N³ factor. */
function fft3(re: Float64Array, im: Float64Array, N: number, sign: number): void {
  const N2 = N * N
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) fft1(re, im, k * N2 + j * N, 1, N, sign)
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) fft1(re, im, k * N2 + i, N, N, sign)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) fft1(re, im, j * N + i, N2, N, sign)
  if (sign > 0) {
    const s = 1 / (N2 * N)
    for (let q = 0; q < N2 * N; q++) {
      re[q]! *= s
      im[q]! *= s
    }
  }
}

/** wavenumbers of every Fourier index, and which survive the 2/3 rule */
interface Grid {
  kx: Float64Array
  ky: Float64Array
  kz: Float64Array
  k2: Float64Array
  keep: Uint8Array
}
const grids = new Map<number, Grid>()
function grid(N: number): Grid {
  let g = grids.get(N)
  if (g) return g
  const n3 = N * N * N,
    kc = N / 3
  g = {
    kx: new Float64Array(n3),
    ky: new Float64Array(n3),
    kz: new Float64Array(n3),
    k2: new Float64Array(n3),
    keep: new Uint8Array(n3),
  }
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = (k * N + j) * N + i,
          a = wave(i, N),
          b = wave(j, N),
          c = wave(k, N)
        g.kx[q] = a
        g.ky[q] = b
        g.kz[q] = c
        g.k2[q] = a * a + b * b + c * c
        g.keep[q] = Math.abs(a) <= kc && Math.abs(b) <= kc && Math.abs(c) <= kc ? 1 : 0
      }
  grids.set(N, g)
  return g
}

/** remove the compressive part (k·û = 0), the mean, and what the 2/3 rule cuts */
function project(re: Float64Array[], im: Float64Array[], N: number): void {
  const g = grid(N)
  for (let q = 0; q < N * N * N; q++) {
    if (!g.keep[q] || g.k2[q] === 0) {
      for (let c = 0; c < 3; c++) re[c]![q] = im[c]![q] = 0
      continue
    }
    const kx = g.kx[q]!,
      ky = g.ky[q]!,
      kz = g.kz[q]!,
      k2 = g.k2[q]!
    const dr = (kx * re[0]![q]! + ky * re[1]![q]! + kz * re[2]![q]!) / k2,
      di = (kx * im[0]![q]! + ky * im[1]![q]! + kz * im[2]![q]!) / k2
    re[0]![q]! -= kx * dr
    re[1]![q]! -= ky * dr
    re[2]![q]! -= kz * dr
    im[0]![q]! -= kx * di
    im[1]![q]! -= ky * di
    im[2]![q]! -= kz * di
  }
}

/** ω̂ = i k × û */
function curl(re: Float64Array[], im: Float64Array[], N: number): [Float64Array[], Float64Array[]] {
  const g = grid(N),
    n3 = N * N * N
  const wr = [0, 1, 2].map(() => new Float64Array(n3)),
    wi = [0, 1, 2].map(() => new Float64Array(n3))
  for (let q = 0; q < n3; q++) {
    const kx = g.kx[q]!,
      ky = g.ky[q]!,
      kz = g.kz[q]!
    // (k × û)
    const cr0 = ky * re[2]![q]! - kz * re[1]![q]!,
      ci0 = ky * im[2]![q]! - kz * im[1]![q]!,
      cr1 = kz * re[0]![q]! - kx * re[2]![q]!,
      ci1 = kz * im[0]![q]! - kx * im[2]![q]!,
      cr2 = kx * re[1]![q]! - ky * re[0]![q]!,
      ci2 = kx * im[1]![q]! - ky * im[0]![q]!
    // times i
    wr[0]![q] = -ci0
    wi[0]![q] = cr0
    wr[1]![q] = -ci1
    wi[1]![q] = cr1
    wr[2]![q] = -ci2
    wi[2]![q] = cr2
  }
  return [wr, wi]
}

/** physical-space copies of a Fourier field */
function physical(re: Float64Array[], im: Float64Array[], N: number): Float64Array[] {
  return re.map((r, c) => {
    const a = Float64Array.from(r),
      b = Float64Array.from(im[c]!)
    fft3(a, b, N, 1)
    return a
  })
}

/** u × ω, projected, in Fourier space; also the physical u and ω it used */
function nonlinear(
  re: Float64Array[],
  im: Float64Array[],
  N: number,
): { nr: Float64Array[]; ni: Float64Array[]; u: Float64Array[]; w: Float64Array[] } {
  const n3 = N * N * N
  const u = physical(re, im, N)
  const [wr, wi] = curl(re, im, N)
  const w = physical(wr, wi, N)
  const nr = [0, 1, 2].map(() => new Float64Array(n3)),
    ni = [0, 1, 2].map(() => new Float64Array(n3))
  for (let q = 0; q < n3; q++) {
    const u0 = u[0]![q]!,
      u1 = u[1]![q]!,
      u2 = u[2]![q]!,
      w0 = w[0]![q]!,
      w1 = w[1]![q]!,
      w2 = w[2]![q]!
    nr[0]![q] = u1 * w2 - u2 * w1
    nr[1]![q] = u2 * w0 - u0 * w2
    nr[2]![q] = u0 * w1 - u1 * w0
  }
  for (let c = 0; c < 3; c++) fft3(nr[c]!, ni[c]!, N, -1)
  project(nr, ni, N)
  return { nr, ni, u, w }
}

function refresh(s: BoxState): void {
  s.u = physical(s.ur, s.ui, s.N)
  const [wr, wi] = curl(s.ur, s.ui, s.N)
  s.w = physical(wr, wi, s.N)
}

/* ── starting ───────────────────────────────────────────────────────────────────────── */

/**
 * A random divergence-free field with its energy in lo ≤ |k| ≤ hi (k_z = 0 only and no u_z when
 * `flat`), random phases from `rand`, scaled to r.m.s. speed `rms`.
 */
function randomField(
  N: number,
  lo: number,
  hi: number,
  flat: boolean,
  rand: () => number,
  rms: number,
): [Float64Array[], Float64Array[]] {
  const g = grid(N),
    n3 = N * N * N
  const re = [0, 1, 2].map(() => new Float64Array(n3)),
    im = [0, 1, 2].map(() => new Float64Array(n3))
  const mid = (lo + hi) / 2
  for (let q = 0; q < n3; q++) {
    const k = Math.sqrt(g.k2[q]!)
    if (k < lo || k > hi || (flat && g.kz[q] !== 0)) continue
    const amp = Math.exp(-((k - mid) ** 2) / 4) / k
    for (let c = 0; c < (flat ? 2 : 3); c++) {
      const ph = 2 * Math.PI * rand(),
        a = amp * Math.sqrt(-2 * Math.log(1 - rand() * 0.999999))
      re[c]![q] = a * Math.cos(ph)
      im[c]![q] = a * Math.sin(ph)
    }
  }
  // a real field: keep the real part in physical space (this makes û(−k) = conj û(k))
  for (let c = 0; c < 3; c++) {
    fft3(re[c]!, im[c]!, N, 1)
    im[c]!.fill(0)
    fft3(re[c]!, im[c]!, N, -1)
  }
  project(re, im, N)
  const u = physical(re, im, N)
  let m = 0
  for (let c = 0; c < 3; c++) for (let q = 0; q < n3; q++) m += u[c]![q]! ** 2
  const scale = rms / Math.sqrt(m / n3 || 1)
  for (let c = 0; c < 3; c++)
    for (let q = 0; q < n3; q++) {
      re[c]![q]! *= scale
      im[c]![q]! *= scale
    }
  return [re, im]
}

export function newBox(opts: BoxOptions): BoxState {
  const o: Required<BoxOptions> = {
    n: 32,
    reynolds: 100,
    seed: 1,
    lo: 2,
    hi: 4,
    noise: 0.01,
    ...opts,
  }
  const N = o.n,
    rand = rng(o.seed)
  let ur: Float64Array[], ui: Float64Array[]
  if (o.setup === 'columns') {
    ;[ur, ui] = randomField(N, o.lo, o.hi, true, rand, 1)
    const [nr, ni] = randomField(N, o.lo, o.hi, false, rand, o.noise)
    for (let c = 0; c < 3; c++)
      for (let q = 0; q < N * N * N; q++) {
        ur[c]![q]! += nr[c]![q]!
        ui[c]![q]! += ni[c]![q]!
      }
  } else [ur, ui] = randomField(N, o.lo, o.hi, false, rand, 1)
  const s: BoxState = { o, N, t: 0, steps: 0, nu: 1 / o.reynolds, ur, ui, u: [], w: [] }
  refresh(s)
  return s
}

/** replace the flow by a given physical velocity field (made divergence-free) */
export function setVelocity(s: BoxState, u: Float64Array[]): BoxState {
  const N = s.N
  for (let c = 0; c < 3; c++) {
    const re = Float64Array.from(u[c]!),
      im = new Float64Array(N * N * N)
    fft3(re, im, N, -1)
    s.ur[c] = re
    s.ui[c] = im
  }
  project(s.ur, s.ui, N)
  refresh(s)
  return s
}

/* ── stepping ───────────────────────────────────────────────────────────────────────── */

export function stepBox(s: BoxState, dt?: number): BoxState {
  const N = s.N,
    n3 = N * N * N,
    g = grid(N)
  let umax = 1e-9
  for (let q = 0; q < n3; q++)
    umax = Math.max(umax, Math.abs(s.u[0]![q]!) + Math.abs(s.u[1]![q]!) + Math.abs(s.u[2]![q]!))
  const h = dt ?? Math.min((0.8 * (L / N)) / umax, 0.1)
  const E = new Float64Array(n3),
    E2 = new Float64Array(n3)
  for (let q = 0; q < n3; q++) {
    E[q] = Math.exp(-s.nu * g.k2[q]! * h)
    E2[q] = Math.exp(-0.5 * s.nu * g.k2[q]! * h)
  }
  const a0r = s.ur,
    a0i = s.ui
  const k1 = nonlinear(a0r, a0i, N)
  const ar = [0, 1, 2].map(() => new Float64Array(n3)),
    ai = [0, 1, 2].map(() => new Float64Array(n3))
  const set = (f: (c: number, q: number) => [number, number]) => {
    for (let c = 0; c < 3; c++)
      for (let q = 0; q < n3; q++) {
        const [x, y] = f(c, q)
        ar[c]![q] = x
        ai[c]![q] = y
      }
  }
  set((c, q) => [
    E2[q]! * (a0r[c]![q]! + 0.5 * h * k1.nr[c]![q]!),
    E2[q]! * (a0i[c]![q]! + 0.5 * h * k1.ni[c]![q]!),
  ])
  const k2 = nonlinear(ar, ai, N)
  set((c, q) => [
    E2[q]! * a0r[c]![q]! + 0.5 * h * k2.nr[c]![q]!,
    E2[q]! * a0i[c]![q]! + 0.5 * h * k2.ni[c]![q]!,
  ])
  const k3 = nonlinear(ar, ai, N)
  set((c, q) => [
    E[q]! * a0r[c]![q]! + h * E2[q]! * k3.nr[c]![q]!,
    E[q]! * a0i[c]![q]! + h * E2[q]! * k3.ni[c]![q]!,
  ])
  const k4 = nonlinear(ar, ai, N)
  for (let c = 0; c < 3; c++)
    for (let q = 0; q < n3; q++) {
      s.ur[c]![q] =
        E[q]! * a0r[c]![q]! +
        (h / 6) * (E[q]! * k1.nr[c]![q]! + 2 * E2[q]! * (k2.nr[c]![q]! + k3.nr[c]![q]!) + k4.nr[c]![q]!)
      s.ui[c]![q] =
        E[q]! * a0i[c]![q]! +
        (h / 6) * (E[q]! * k1.ni[c]![q]! + 2 * E2[q]! * (k2.ni[c]![q]! + k3.ni[c]![q]!) + k4.ni[c]![q]!)
    }
  refresh(s)
  s.t += h
  s.steps++
  return s
}

/* ── measuring ──────────────────────────────────────────────────────────────────────── */

export interface BoxReading {
  /** ½⟨|u|²⟩ */
  energy: number
  /** ½⟨|ω|²⟩ */
  enstrophy: number
  /** ⟨u·ω⟩ */
  helicity: number
  /** ⟨u·ω⟩ / (u_rms ω_rms), between −1 and 1 */
  relativeHelicity: number
  /** ⟨max(h, 0)⟩ / ⟨|h|⟩: the share of the screwing that is right-handed */
  rightShare: number
  /** ⟨ω⟩, each component: zero on a closed space */
  total: [number, number, number]
  /** ⟨max(ω_z, 0)⟩: the z-turning of the anticlockwise part (equal to the clockwise part's) */
  zPlus: number
  /** separate blobs where ω_z is stronger than a quarter of its largest, of each sign */
  blobsPlus: number
  blobsMinus: number
  /** share of the energy in the largest pattern the cube allows (|k| = 1) */
  largest: number
  /** helicity of that largest pattern over twice its energy: +1 all right-handed, −1 all left */
  largestHanded: number
  /** share of the energy that varies along z (zero for a flow of straight columns) */
  threeD: number
}

export function readBox(s: BoxState): BoxReading {
  const N = s.N,
    n3 = N * N * N,
    g = grid(N)
  let e = 0,
    z = 0,
    hs = 0,
    hp = 0,
    ha = 0,
    zp = 0
  const tot: [number, number, number] = [0, 0, 0]
  for (let q = 0; q < n3; q++) {
    const u0 = s.u[0]![q]!,
      u1 = s.u[1]![q]!,
      u2 = s.u[2]![q]!,
      w0 = s.w[0]![q]!,
      w1 = s.w[1]![q]!,
      w2 = s.w[2]![q]!
    e += u0 * u0 + u1 * u1 + u2 * u2
    z += w0 * w0 + w1 * w1 + w2 * w2
    const h = u0 * w0 + u1 * w1 + u2 * w2
    hs += h
    ha += Math.abs(h)
    if (h > 0) hp += h
    if (w2 > 0) zp += w2
    tot[0] += w0
    tot[1] += w1
    tot[2] += w2
  }
  // spectral: |k| = 1 share and its handedness, and the energy away from k_z = 0
  let e1 = 0,
    h1 = 0,
    eAll = 0,
    e3 = 0
  const [wr, wi] = curl(s.ur, s.ui, N)
  for (let q = 0; q < n3; q++) {
    let eq = 0,
      hq = 0
    for (let c = 0; c < 3; c++) {
      eq += s.ur[c]![q]! ** 2 + s.ui[c]![q]! ** 2
      hq += s.ur[c]![q]! * wr[c]![q]! + s.ui[c]![q]! * wi[c]![q]!
    }
    eAll += eq
    if (g.kz[q] !== 0) e3 += eq
    if (g.k2[q] === 1) {
      e1 += eq
      h1 += hq
    }
  }
  const [bp, bm] = blobs(s.w[2]!, N)
  return {
    energy: (0.5 * e) / n3,
    enstrophy: (0.5 * z) / n3,
    helicity: hs / n3,
    relativeHelicity: hs / Math.sqrt(e * z || 1),
    rightShare: ha > 0 ? hp / ha : 0.5,
    total: [tot[0] / n3, tot[1] / n3, tot[2] / n3],
    zPlus: zp / n3,
    blobsPlus: bp,
    blobsMinus: bm,
    largest: eAll > 0 ? e1 / eAll : 0,
    largestHanded: e1 > 0 ? h1 / e1 : 0,
    threeD: eAll > 0 ? e3 / eAll : 0,
  }
}

/** count connected regions (wrapping round the cube) where ±f > ¼ max|f| */
function blobs(f: Float64Array, N: number): [number, number] {
  const n3 = N * N * N
  let m = 0
  for (let q = 0; q < n3; q++) m = Math.max(m, Math.abs(f[q]!))
  const thr = 0.25 * m
  const out: number[] = []
  for (const sign of [1, -1]) {
    const seen = new Uint8Array(n3)
    let count = 0
    const stack: number[] = []
    for (let q0 = 0; q0 < n3; q0++) {
      if (seen[q0] || sign * f[q0]! <= thr) continue
      count++
      seen[q0] = 1
      stack.push(q0)
      while (stack.length) {
        const q = stack.pop()!
        const i = q % N,
          j = Math.floor(q / N) % N,
          k = Math.floor(q / (N * N))
        for (const [di, dj, dk] of [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ] as const) {
          const p =
            ((((k + dk) % N) + N) % N) * N * N + ((((j + dj) % N) + N) % N) * N + ((((i + di) % N) + N) % N)
          if (!seen[p] && sign * f[p]! > thr) {
            seen[p] = 1
            stack.push(p)
          }
        }
      }
    }
    out.push(count)
  }
  return [out[0]!, out[1]!]
}
