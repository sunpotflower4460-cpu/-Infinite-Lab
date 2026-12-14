import { point } from '../../geometry/types'
import { detCos, detSin } from '../../math/detmath'
import type { BinaryConstant } from '../../math/exactReduce'
import { paramsToEnv, runFormulas, traceSymbols } from '../core/Experiment'
import {
  add,
  assign,
  cos,
  div,
  floor,
  mod,
  modTau,
  mul,
  num,
  PI,
  sin,
  sub,
  v,
  type FormulaSet,
} from '../core/formula'
import type {
  ExperimentDefinition,
  GeometryExperiment,
  ParamValues,
  StepContext,
  TraceSink,
} from '../core/types'

/**
 * Two-Arm 3D: Sync — the Torus machine with a pulse coupling between the two arms.
 *
 * Without coupling (K = 0) this is exactly the Torus experiment: θ₁ = t, θ₂ = C·t, and for an
 * irrational C the pen never returns and fills the torus. With K > 0, each time arm 1 passes
 * angle 0 it gives arm 2 one nudge, −K·sin θ₂ (pulse coupling: one push per lap, as a pacemaker
 * resets a heart cell or one firefly's flash shifts another's). Between nudges both arms turn
 * freely at their own natural speeds 1 and C.
 *
 * Sampled once per lap of arm 1, this is exactly the sine circle map
 *   θ₂ ← θ₂ + 2πC − K·sin θ₂,
 * the standard model of phase locking (Arnold tongues): nothing in the rule names a target
 * ratio. Whether the pen locks onto a closed loop, and onto which fraction p/q, is decided by
 * C and K and is read off by the meter below, not imposed. K < 1 keeps the map invertible;
 * K > 1 allows chaos.
 *
 * Reversed (reverse2): arm 2 turns the other way, θ₂⁰ = −(C + Δ)·t. On the torus this is the
 * mirror image through the table (z → −z, same shadow from above); the per-lap drift changes
 * sign. The rule is the same, so whatever locks, locks as the mirror image (p/q → −p/q).
 *
 * Precision: θ₁ and the free part C·t are reduced exactly in BigInt (as in Torus), the nudges
 * are added in float64 — so K = 0 reproduces the Torus coordinates bit for bit, and K > 0 is
 * deterministic but no longer exact.
 */
export const SYNC_ID = 'two-arm-torus-sync'

const syncFormulas: FormulaSet = [
  assign('theta1', modTau([v('n'), v('dt')]), 'arm 1 angle, speed 1 (exact BigInt reduction)'),
  assign('dir2', sub(num(1), mul(num(2), v('reverse2'))), 'arm 2 direction: +1 same as arm 1, −1 reversed'),
  assign(
    'arm2',
    add(modTau([v('n'), v('dt')], true), modTau([v('n'), v('dt'), v('detune')])),
    'arm 2 turned at natural speed C + Δ (each part reduced exactly in BigInt)',
  ),
  assign(
    'free2',
    mod(sub(v('arm2'), mul(mul(num(2), v('reverse2')), v('arm2'))), mul(num(2), PI)),
    'arm 2 without nudges: +arm2, or −arm2 when reversed (exact sign change)',
  ),
  assign(
    'lap',
    floor(add(div(sub(add(v('theta1_prev'), v('dt')), v('theta1')), mul(num(2), PI)), num(0.5))),
    '1 if arm 1 passed angle 0 during this step, else 0',
  ),
  assign(
    'psi',
    add(
      sub(v('free2'), mul(v('dir2'), add(modTau([v('theta1')], true), modTau([v('theta1'), v('detune')])))),
      v('delta_prev'),
    ),
    'arm 2 angle at the moment arm 1 passed 0 (used when lap = 1)',
  ),
  assign('kick', mul(mul(v('K'), v('lap')), sin(v('psi'))), 'the nudge: K·sin(arm 2 angle), once per lap'),
  assign('delta', mod(sub(v('delta_prev'), v('kick')), mul(num(2), PI)), 'all nudges so far (+ start phase)'),
  assign('theta2', mod(add(v('free2'), v('delta')), mul(num(2), PI)), 'arm 2 angle = free turn + nudges'),
  assign(
    'rho',
    add(v('r1'), mul(v('r2'), cos(v('theta2')))),
    'horizontal reach: arm 1 + level part of arm 2',
  ),
  assign('x', mul(v('scale'), mul(v('rho'), cos(v('theta1')))), 'pen x'),
  assign('y', mul(v('scale'), mul(v('rho'), sin(v('theta1')))), 'pen y'),
  assign('z', mul(v('scale'), mul(v('r2'), sin(v('theta2')))), 'pen z: arm 2 turns in the vertical plane'),
]

const symbols = {
  theta1: 'θ₁',
  theta1_prev: 'θ₁[n−1]',
  dir2: 's₂',
  arm2: 'φ₂',
  free2: 'θ₂⁰',
  detune: 'Δ',
  lap: 'lap',
  psi: 'ψ',
  kick: 'kick',
  delta: 'δ',
  delta_prev: 'δ[n−1]',
  theta2: 'θ₂',
  rho: 'ρ',
  x: 'x[n]',
  y: 'y[n]',
  z: 'z[n]',
}

// ---- the meter ------------------------------------------------------------------------

const TAU = 2 * Math.PI
/** Longest return period q looked for, in laps of arm 1. */
export const MAX_Q = 60
/** Two lap-samples closer than this (radians) count as the same point. */
export const RETURN_EPS = 1e-9
/** Laps averaged for the measured speed ratio. */
const RATIO_WINDOW = 200
/** The "nearest return" readout looks at q ≤ NEAR_Q only (short, visible periods). */
export const NEAR_Q = 12
/** Laps kept for the strobe chart. */
export const HISTORY = 1000
/** Weight of the newest lap in the running mean of the per-q mismatch. */
const DRIFT_ALPHA = 1 / 16

/**
 * What is measured, once per lap of arm 1, from the angle ψ of arm 2 at that moment
 * (the "strobe" sample). Nothing here feeds back into the rule.
 */
export interface SyncMeterState {
  laps: number
  /** The last MAX_Q strobe samples, newest at (laps − 1) % MAX_Q. */
  ring: number[]
  /** runs[q]: consecutive laps on which the sample equalled the one q laps earlier. */
  runs: number[]
  /** drift[q]: running mean of the mismatch with the sample q laps earlier (radians). */
  drift: number[]
  /** sin ψ of the last RATIO_WINDOW laps, for the measured speed ratio. */
  sins: number[]
  sinSum: number
  /** Arm-2 angle (degrees, 0–360) at the last HISTORY laps, for the strobe chart; hist[0] is lap histStart. */
  hist: number[]
  histStart: number
}

export function newMeter(): SyncMeterState {
  return {
    laps: 0,
    ring: new Array<number>(MAX_Q).fill(0),
    runs: new Array<number>(MAX_Q + 1).fill(0),
    drift: new Array<number>(MAX_Q + 1).fill(Number.POSITIVE_INFINITY),
    sins: [],
    sinSum: 0,
    hist: [],
    histStart: 1,
  }
}

const wrap = (a: number): number => {
  const m = a % TAU
  return m < 0 ? m + TAU : m
}

/** Shortest distance between two angles (radians, 0 … π). */
export function circularDistance(a: number, b: number): number {
  const d = Math.abs(wrap(a) - wrap(b))
  return d > Math.PI ? TAU - d : d
}

/** Record one lap: psi = arm-2 angle when arm 1 passed 0, sinPsi = its sine as used by the rule. */
export function recordLap(m: SyncMeterState, psi: number, sinPsi: number): void {
  const phase = wrap(psi)
  for (let q = 1; q <= MAX_Q && q <= m.laps; q++) {
    const earlier = m.ring[(m.laps - q) % MAX_Q]!
    const d = circularDistance(phase, earlier)
    m.runs[q] = d < RETURN_EPS ? m.runs[q]! + 1 : 0
    m.drift[q] = Number.isFinite(m.drift[q]!) ? m.drift[q]! + DRIFT_ALPHA * (d - m.drift[q]!) : d
  }
  m.ring[m.laps % MAX_Q] = phase
  m.laps++
  m.hist.push((phase * 180) / Math.PI)
  if (m.hist.length > HISTORY) {
    m.hist.shift()
    m.histStart++
  }
  m.sins.push(sinPsi)
  m.sinSum += sinPsi
  if (m.sins.length > RATIO_WINDOW) m.sinSum -= m.sins.shift()!
}

export interface SyncReading {
  /** Laps of arm 1 so far. */
  laps: number
  /** Measured speed ratio (laps of arm 2 per lap of arm 1): p / q when closed, else the recent mean. */
  ratio: number
  /** Return period in laps of arm 1 when the path has closed, else null. */
  q: number | null
  /** Laps of arm 2 in those q laps (ratio = p / q), when closed. */
  p: number | null
  /** The lap from which the path has repeated, when closed. */
  since: number | null
  /** The q ≤ NEAR_Q with the smallest recent mismatch, and that mismatch (radians). */
  nearestQ: number | null
  mismatch: number | null
}

/**
 * Closed means: the lap-sample has equalled the one q laps earlier for at least
 * max(3q, 12) laps in a row (smallest such q).
 */
export function readMeter(m: SyncMeterState, C: number, K: number): SyncReading {
  const ratio = m.sins.length === 0 ? C : C - (K * m.sinSum) / m.sins.length / TAU
  let q: number | null = null
  for (let k = 1; k <= MAX_Q; k++)
    if (m.runs[k]! >= Math.max(3 * k, 12)) {
      q = k
      break
    }
  let nearestQ: number | null = null
  for (let k = 1; k <= NEAR_Q; k++)
    if (Number.isFinite(m.drift[k]!) && (nearestQ === null || m.drift[k]! < m.drift[nearestQ]! - 1e-12))
      nearestQ = k
  let p: number | null = null
  if (q !== null) {
    // arm-2 laps during the last q laps of arm 1: Σ (2πC − K sin ψ) / 2π
    let s = 0
    for (let i = m.sins.length - q; i < m.sins.length; i++) s += m.sins[i]!
    p = Math.round(q * C - (K * s) / TAU)
  }
  return {
    laps: m.laps,
    ratio: q !== null && p !== null ? p / q : ratio,
    q,
    p,
    since: q === null ? null : m.laps - m.runs[q]! - q,
    nearestQ,
    mismatch: nearestQ === null ? null : m.drift[nearestQ]!,
  }
}

/** C as float64 from its high-precision binary form (for the measured ratio only). */
export function constantValue(c: BinaryConstant): number {
  const shift = BigInt(Math.max(0, c.bits - 62))
  return Number(c.raw >> shift) / 2 ** (c.bits - Number(shift))
}

// ---- the experiment -------------------------------------------------------------------

interface SyncState {
  theta1: number
  delta: number
  meter: SyncMeterState
}

class TorusSync implements GeometryExperiment<SyncState> {
  private constantRef: BinaryConstant | null = null
  private constantFloat = 0
  private params: ParamValues = {}
  private paramEnv: Record<string, number> = {}
  private state: SyncState = { theta1: 0, delta: 0, meter: newMeter() }

  initialize(config: { params: ParamValues }): void {
    this.params = { ...config.params }
    this.paramEnv = paramsToEnv(this.params)
    this.reset()
  }

  step(ctx: StepContext, trace?: TraceSink) {
    const env = runFormulas(
      syncFormulas,
      {
        ...this.paramEnv,
        n: ctx.index,
        digit: ctx.digit,
        theta1_prev: this.state.theta1,
        delta_prev: this.state.delta,
      },
      trace ? traceSymbols(symbols, ctx) : symbols,
      trace,
      { constant: ctx.constant.binary, pi: ctx.constant.pi },
    )
    const K = this.paramEnv.K!
    if (env.lap === 1) recordLap(this.state.meter, env.psi!, detSin(env.psi!))
    this.state.theta1 = env.theta1!
    this.state.delta = env.delta!
    if (this.constantRef !== ctx.constant.binary) {
      this.constantRef = ctx.constant.binary
      this.constantFloat = constantValue(ctx.constant.binary)
    }
    const natural = (this.paramEnv.reverse2 ? -1 : 1) * (this.constantFloat + this.paramEnv.detune!)
    const reading = readMeter(this.state.meter, natural, K)
    // Measurements (not part of the rule): shown by the Sync readout and kept in exports.
    env.sync_laps = reading.laps
    env.sync_ratio = reading.ratio
    env.sync_q = reading.q ?? 0
    env.sync_p = reading.p ?? 0
    env.sync_since = reading.since ?? -1
    env.sync_nearest_q = reading.nearestQ ?? 0
    env.sync_mismatch = reading.mismatch ?? -1
    const overlay =
      this.params.drawArms && trace
        ? [
            point(0, 0, 0),
            point(env.scale! * env.r1! * detCos(env.theta1!), env.scale! * env.r1! * detSin(env.theta1!), 0),
            point(env.x!, env.y!, env.z!),
          ]
        : undefined
    const m = this.state.meter
    const series = trace ? { start: m.histStart, values: m.hist.slice() } : undefined
    return { instructions: [point(env.x!, env.y!, env.z!)], env, overlay, series }
  }

  snapshot(): SyncState {
    return structuredClone(this.state)
  }

  restore(state: SyncState): void {
    this.state = structuredClone(state)
  }

  reset(): void {
    const start = Number(this.params.phase2 ?? 0)
    this.state = { theta1: 0, delta: wrap((start * Math.PI) / 180), meter: newMeter() }
  }
}

export const twoArmTorusSync: ExperimentDefinition = {
  id: SYNC_ID,
  name: 'Two-Arm 3D: Sync (torus with coupling K)',
  description:
    'Torus machine (speeds 1 and {C}) where arm 1 nudges arm 2 by −K·sin θ₂ once per lap (pulse coupling; sampled per lap this is the sine circle map). K = 0 is the Torus; with K > 0 the pen may lock onto a closed loop — which fraction, if any, is measured, not set.',
  view: '3d',
  parameters: [
    { key: 'dt', label: 'dt (per step)', type: 'number', default: 0.05, min: 0.0001, max: 1, step: 0.001 },
    {
      key: 'K',
      label: 'K (coupling, 0 = none)',
      type: 'number',
      default: 0,
      min: 0,
      max: 2,
      step: 0.001,
      description: 'Strength of the once-per-lap nudge. K < 1: invertible; K > 1: chaos possible',
    },
    {
      key: 'detune',
      label: 'Δ (natural ratio = C + Δ)',
      type: 'number',
      default: 0,
      min: -1,
      max: 1,
      step: 0.0001,
      description: 'Shifts the natural speed of arm 2 away from C (0 keeps C exactly)',
    },
    {
      key: 'reverse2',
      label: 'ARM 2 REVERSED',
      type: 'boolean',
      default: false,
      description: 'Arm 2 turns the other way (natural ratio −(C + Δ)): the mirror image of the torus',
    },
    {
      key: 'phase2',
      label: 'ARM 2 START (°)',
      type: 'number',
      default: 0,
      min: 0,
      max: 359,
      step: 1,
    },
    { key: 'r1', label: 'ARM 1 (= torus R)', type: 'number', default: 1.3, min: 0, max: 5, step: 0.05 },
    { key: 'r2', label: 'ARM 2 (= tube r)', type: 'number', default: 1, min: 0, max: 5, step: 0.05 },
    { key: 'scale', label: 'SCALE', type: 'number', default: 100, min: 1, max: 1000, step: 1 },
    {
      key: 'drawArms',
      label: 'SHOW ARMS',
      type: 'boolean',
      default: true,
      description: 'Arms at the current step',
    },
  ],
  formulas: syncFormulas,
  symbols,
  extent: (p) => {
    const r = p.scale! * (Math.abs(p.r1!) + Math.abs(p.r2!))
    return {
      minX: -r,
      maxX: r,
      minY: -r,
      maxY: r,
      minZ: -p.scale! * Math.abs(p.r2!),
      maxZ: p.scale! * Math.abs(p.r2!),
    }
  },
  create: () => new TorusSync(),
}
