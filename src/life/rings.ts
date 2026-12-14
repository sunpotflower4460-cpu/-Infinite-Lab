import { ringVelocity } from './heart'

/**
 * Two coaxial vortex rings, nothing else: the same law as the heart's ring (inviscid,
 * axisymmetric, Biot–Savart between coaxial rings), started from two rings of radius R = 1.
 *
 *  - 'head-on': the second ring is the mirror image of the first (opposite circulation), facing
 *    it. Each moves toward the other.
 *  - 'leapfrog': both rings turn the same way, one behind the other.
 *
 * Each core is a small Gaussian blob of circulation made of 19 ring elements (centre + 6 + 12),
 * so cores can deform. The blood-like fluid around each core is followed with tracers coloured by
 * the ring they started in. Units: R = 1, |Γ| = 1 (time in R²/Γ).
 */

export type RingsMode = 'head-on' | 'leapfrog'

export interface RingsOptions {
  mode: RingsMode
  /** Distance between the two cores along the axis (units of R). */
  gap?: number
  /** Gaussian core radius a (units of R). */
  core?: number
  dt?: number
}

export interface RingsState {
  o: Required<RingsOptions>
  t: number
  steps: number
  delta: number
  /** elements: r, z, Γ, which ring (0/1) */
  r: Float64Array
  z: Float64Array
  g: Float64Array
  ring: Uint8Array
  /** tracers: r, z, azimuth, which ring they started in */
  tr: Float64Array
  tz: Float64Array
  tth: Float64Array
  tring: Uint8Array
}

/**
 * Defaults per mode. Leapfrogging lasts only with thin cores (a ≲ 0.1 R at gap 1 here; thicker
 * cores at a smaller gap pass a few times and then tangle), head-on rings are followed until
 * they have spread to about 5 R, where the flattened cores get thinner than the elements.
 */
export const RING_DEFAULTS = {
  'head-on': { gap: 3, core: 0.15, dt: 0.02, end: 14 },
  leapfrog: { gap: 1, core: 0.08, dt: 0.01, end: 30 },
} as const

export function newRings(opts: RingsOptions): RingsState {
  const d = RING_DEFAULTS[opts.mode]
  const o: Required<RingsOptions> = { gap: d.gap, core: d.core, dt: d.dt, ...opts }
  const a = o.core
  const centres: [number, number, number][] =
    o.mode === 'head-on'
      ? [
          [1, -o.gap / 2, 1],
          [1, o.gap / 2, -1],
        ]
      : [
          [1, 0, 1],
          [1, o.gap, 1],
        ]
  // core blob: offsets (ρ, φ) on shells 0, a/1.6·..., weights ∝ exp(−ρ²/a²) × area
  const blob: [number, number, number][] = [[0, 0, 1]]
  for (const [n, rho] of [
    [6, 0.7 * a],
    [12, 1.4 * a],
  ] as const)
    for (let k = 0; k < n; k++) {
      const ph = (2 * Math.PI * (k + (n === 12 ? 0.5 : 0))) / n
      blob.push([
        rho * Math.cos(ph),
        rho * Math.sin(ph),
        Math.exp(-(rho * rho) / (a * a)) * (n === 6 ? 1 : 2),
      ])
    }
  const wsum = blob.reduce((s, b) => s + b[2], 0)
  const r: number[] = [],
    z: number[] = [],
    g: number[] = [],
    ring: number[] = []
  centres.forEach(([R, Z, G], k) => {
    const flip = o.mode === 'head-on' && k === 1 ? -1 : 1
    for (const [dr, dz, w] of blob) {
      r.push(R + dr)
      z.push(Z + flip * dz)
      g.push((G * w) / wsum)
      ring.push(k)
    }
  })
  // tracers: polar grid around each core out to 2.6 a
  const tr: number[] = [],
    tz: number[] = [],
    tring: number[] = []
  centres.forEach(([R, Z], k) => {
    const flip = o.mode === 'head-on' && k === 1 ? -1 : 1
    for (let i = 1; i <= 8; i++)
      for (let j = 0; j < 6 * i; j++) {
        const rho = (i / 8) * 2.6 * a,
          ph = (2 * Math.PI * (j + 0.5 * (i % 2))) / (6 * i)
        tr.push(R + rho * Math.cos(ph))
        tz.push(Z + flip * rho * Math.sin(ph))
        tring.push(k)
      }
  })
  const golden = Math.PI * (3 - Math.sqrt(5))
  return {
    o,
    t: 0,
    steps: 0,
    delta: 0.5 * a,
    r: Float64Array.from(r),
    z: Float64Array.from(z),
    g: Float64Array.from(g),
    ring: Uint8Array.from(ring),
    tr: Float64Array.from(tr),
    tz: Float64Array.from(tz),
    tth: Float64Array.from(tr, (_, i) => i * golden),
    tring: Uint8Array.from(tring),
  }
}

const tmp: [number, number] = [0, 0]

function velocity(s: RingsState, er: Float64Array, ez: Float64Array, r: number, z: number): void {
  tmp[0] = 0
  tmp[1] = 0
  for (let j = 0; j < er.length; j++) ringVelocity(r, z, er[j]!, ez[j]!, s.g[j]!, s.delta, tmp)
}

/** One Heun (RK2) step for elements and tracers. */
export function stepRings(s: RingsState): RingsState {
  const dt = s.o.dt
  const n = s.r.length,
    nt = s.tr.length
  const k1 = new Float64Array(2 * (n + nt))
  const pr = new Float64Array(n),
    pz = new Float64Array(n)
  const at = (i: number): [number, number] => (i < n ? [s.r[i]!, s.z[i]!] : [s.tr[i - n]!, s.tz[i - n]!])
  for (let i = 0; i < n + nt; i++) {
    const [r, z] = at(i)
    velocity(s, s.r, s.z, r, z)
    k1[2 * i] = tmp[0]
    k1[2 * i + 1] = tmp[1]
    if (i < n) {
      pr[i] = Math.abs(r + dt * tmp[0])
      pz[i] = z + dt * tmp[1]
    }
  }
  for (let i = 0; i < n + nt; i++) {
    const [r, z] = at(i)
    const mr = Math.abs(r + dt * k1[2 * i]!),
      mz = z + dt * k1[2 * i + 1]!
    velocity(s, pr, pz, mr, mz)
    const nr = Math.abs(r + 0.5 * dt * (k1[2 * i]! + tmp[0])),
      nz = z + 0.5 * dt * (k1[2 * i + 1]! + tmp[1])
    if (i < n) {
      s.r[i] = nr
      s.z[i] = nz
    } else {
      s.tr[i - n] = nr
      s.tz[i - n] = nz
    }
  }
  if (s.o.mode === 'head-on') mirror(s)
  s.t += dt
  s.steps++
  return s
}

/**
 * Head-on rings start as exact mirror images through z = 0, and the law keeps that symmetry;
 * copying ring 0's mirror onto ring 1 after each step only stops round-off from breaking it.
 */
function mirror(s: RingsState): void {
  const n = s.r.length / 2,
    m = s.tr.length / 2
  for (let i = 0; i < n; i++) {
    s.r[n + i] = s.r[i]!
    s.z[n + i] = -s.z[i]!
  }
  for (let i = 0; i < m; i++) {
    s.tr[m + i] = s.tr[i]!
    s.tz[m + i] = -s.tz[i]!
  }
}

/** Circulation-weighted centre of each core. */
export function cores(s: RingsState): [{ r: number; z: number }, { r: number; z: number }] {
  const out = [
    { r: 0, z: 0, w: 0 },
    { r: 0, z: 0, w: 0 },
  ]
  for (let i = 0; i < s.r.length; i++) {
    const c = out[s.ring[i]!]!,
      w = Math.abs(s.g[i]!)
    c.r += w * s.r[i]!
    c.z += w * s.z[i]!
    c.w += w
  }
  return [
    { r: out[0]!.r / out[0]!.w, z: out[0]!.z / out[0]!.w },
    { r: out[1]!.r / out[1]!.w, z: out[1]!.z / out[1]!.w },
  ]
}

/** Total impulse along the axis, P = π Σ Γ r² — conserved by the exact dynamics. */
export function impulse(s: RingsState): number {
  let p = 0
  for (let i = 0; i < s.r.length; i++) p += Math.PI * s.g[i]! * s.r[i]! ** 2
  return p
}

export interface RingsObserver {
  /** times at which the rings passed through each other (leapfrog): the order along z swapped */
  passes: number[]
  lastOrder: number
  /** unwrapped angle of the line from core A to core B in the cut (r, z) (rad) */
  orbit: number
  lastAngle: number
  /** largest ring radius so far */
  maxRadius: number
}

const angleAB = (s: RingsState) => {
  const [a, b] = cores(s)
  return Math.atan2(b.z - a.z, b.r - a.r)
}

export function newRingsObserver(s: RingsState): RingsObserver {
  const [a, b] = cores(s)
  return {
    passes: [],
    lastOrder: Math.sign(b.z - a.z),
    orbit: 0,
    lastAngle: angleAB(s),
    maxRadius: Math.max(a.r, b.r),
  }
}

export function observeRings(s: RingsState, ob: RingsObserver): void {
  const [a, b] = cores(s)
  const order = Math.sign(b.z - a.z)
  if (order !== 0 && order !== ob.lastOrder) {
    ob.passes.push(s.t)
    ob.lastOrder = order
  }
  const ang = angleAB(s)
  let d = ang - ob.lastAngle
  if (d > Math.PI) d -= 2 * Math.PI
  if (d < -Math.PI) d += 2 * Math.PI
  ob.orbit += d
  ob.lastAngle = ang
  ob.maxRadius = Math.max(ob.maxRadius, a.r, b.r)
}
