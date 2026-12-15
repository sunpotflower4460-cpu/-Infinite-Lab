/**
 * A breathing torus: two coaxial vortex rings of the same sign (the leapfrog of section 4),
 * followed only through their radii and core sizes. Nothing here tells the rings to breathe:
 * they move by the velocity each induces on the other (rings.ts), and the measures below only
 * read what happens.
 *
 * Exact for the law (inviscid axisymmetric flow, no swirl):
 * - the impulse P = π Σ Γ r² is conserved, so with equal circulations the mean of the two
 *   radii squared stays fixed while one ring grows and the other shrinks;
 * - each ring keeps its circulation (Kelvin), and ω_θ / r is carried by the fluid, so a thin
 *   core keeps a² R (its volume) and spins faster as the ring grows.
 */
import { cores, impulse, newRings, stepRings, type RingsState } from './rings'

export const BREATH_CORE = 0.08
/**
 * Time step per spacing. At spacing 1, dt 0.01 and 0.0025 agree to t = 30 (passes within 0.05,
 * core sizes within 0.005); dt 0.005 happens to spread one core after t ≈ 18, so the cores are
 * sensitive, and the radii are not. The wider spacings need the smaller step.
 */
export const breathDt = (gap: number) => (gap === 1 ? 0.01 : 0.005)
/**
 * How far each spacing is followed. The first passage converges with the time step at every
 * spacing tried (1–5). At spacing 1 all four passages do; at spacing 2 the second one moves by
 * about 1 with the step and the third by about 4, and at 3 and more the cores deform during the
 * long approach. So those runs stop soon after the passages that hold.
 */
export const BREATH_END: Record<number, number> = { 1: 30, 2: 45, 3: 36, 4: 66 }
export const BREATH_GAPS = [1, 2, 3, 4] as const

export function newBreath(gap: number, dt = breathDt(gap)): RingsState {
  const s = newRings({ mode: 'leapfrog', gap, core: BREATH_CORE, dt })
  // no tracers: only the rings themselves are followed here
  s.tr = new Float64Array(0)
  s.tz = new Float64Array(0)
  s.tth = new Float64Array(0)
  s.tring = new Uint8Array(0)
  return s
}

/** Circulation-weighted rms distance of ring k's elements from its centre (the core size). */
export function coreSize(s: RingsState, k: number): number {
  const c = cores(s)[k]!
  let w = 0,
    m = 0
  for (let i = 0; i < s.r.length; i++)
    if (s.ring[i] === k) {
      const g = Math.abs(s.g[i]!)
      w += g
      m += g * ((s.r[i]! - c.r) ** 2 + (s.z[i]! - c.z) ** 2)
    }
  return Math.sqrt(m / w)
}

export interface BreathSample {
  t: number
  r: [number, number]
  /** z of each core, relative to the mean of the two */
  z: [number, number]
  a: [number, number]
}

export interface BreathRecord {
  gap: number
  end: number
  p0: number
  a0: number
  samples: BreathSample[]
  /** times at which the order of the two rings along the axis swapped */
  passes: number[]
  lastOrder: number
  /** |R1 − R2| at every step up to the first passage, for the shape of the first half-breath */
  diff: number[]
  /**
   * Shape of the first half-breath: the fraction of its time at which the two radii have moved
   * half as far apart as they are at the passage. 0.5 is an even change; near 1 means a long
   * quiet stretch and then a quick change.
   */
  half: number | null
  /** smallest radius / core size up to the first passage (the hole of a ring closes at 1) */
  holeMin: number
  /** the rings at the first passage (core sizes are reliable there at spacing 1 and 2) */
  atPass: BreathSample | null
}

const SAMPLE_EVERY = 0.1

export function newBreathRecord(s: RingsState, gap: number): BreathRecord {
  const rec: BreathRecord = {
    gap,
    end: BREATH_END[gap] ?? 30,
    p0: impulse(s),
    a0: coreSize(s, 0),
    samples: [],
    passes: [],
    lastOrder: 1,
    diff: [],
    half: null,
    holeMin: Infinity,
    atPass: null,
  }
  sample(s, rec)
  return rec
}

function sample(s: RingsState, rec: BreathRecord): BreathSample {
  const [a, b] = cores(s)
  const zm = (a.z + b.z) / 2
  const sa = coreSize(s, 0),
    sb = coreSize(s, 1)
  if (rec.passes.length === 0) rec.holeMin = Math.min(rec.holeMin, a.r / sa, b.r / sb)
  const x: BreathSample = { t: s.t, r: [a.r, b.r], z: [a.z - zm, b.z - zm], a: [sa, sb] }
  rec.samples.push(x)
  return x
}

/** One step of the law, then the measures. */
export function stepBreath(s: RingsState, rec: BreathRecord): void {
  stepRings(s)
  const [a, b] = cores(s)
  if (rec.passes.length === 0) rec.diff.push(Math.abs(a.r - b.r))
  const order = Math.sign(b.z - a.z)
  if (order !== 0 && order !== rec.lastOrder) {
    rec.passes.push(s.t)
    rec.lastOrder = order
    if (rec.passes.length === 1) {
      const d = rec.diff,
        target = d[d.length - 1]! / 2
      const i = d.findIndex((x) => x >= target)
      rec.half = ((i + 1) * s.o.dt) / s.t
      rec.atPass = sample(s, rec)
      return
    }
  }
  const last = rec.samples[rec.samples.length - 1]!
  if (s.t - last.t >= SAMPLE_EVERY - 1e-9) sample(s, rec)
}

/** sqrt of the mean of the two radii squared: fixed by the conserved impulse (equal Γ). */
export const rmsRadius = (r: [number, number]) => Math.sqrt((r[0] ** 2 + r[1] ** 2) / 2)
