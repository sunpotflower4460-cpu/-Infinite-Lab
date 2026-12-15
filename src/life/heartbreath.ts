/**
 * Heartbeat and breathing on one torus (room section 11).
 *
 * The slow arm is breathing, the fast arm the heartbeat — the same picture as the sync lever.
 * At each breath start b_j we read where the heart's arm is, θ_j = φ_h(b_j) (the heart phase
 * is 2π·k at beat k and runs straight between beats), and fit the per-breath strobe map
 *
 *     Δ_j = θ_{j+1} − θ_j = A + B sin θ_j + C cos θ_j + e_j
 *
 * K = √(B² + C²) is the pull (rad per breath), ν = A/2π the beats per breath,
 * d = 2π|ν − round ν| the lock threshold without noise, σ = std(e) the noise. A window of 7
 * breaths is "in step" when |mean exp(iθ)| ≥ 0.8. The same numbers as research/heart_torus.py.
 */

export const TAU = 2 * Math.PI
export const STEP_WINDOW = 7
export const STEP_GAMMA = 0.8
/** below this spread (1 − |mean e^iθ|) the strobe points sit at one place and K is not measurable */
export const DEGENERATE_SPREAD = 0.02

export interface HeartBreathRecord {
  /** heartbeat times, seconds, increasing */
  beats: number[]
  /** breath start times, seconds, increasing */
  breaths: number[]
}

export interface StrobeFit {
  A: number
  B: number
  C: number
  K: number
  nu: number
  d: number
  sigma: number
  n: number
  /** share of 7-breath windows that are in step */
  frac: number
  /** the strobe points sit at nearly one place: K cannot be measured (reported as 0) */
  degenerate: boolean
}

/** linear interpolation of y over increasing x (clamped at the ends) */
function interp(x: number, xs: number[], ys: (i: number) => number): number {
  const n = xs.length
  if (x <= xs[0]!) return ys(0)
  if (x >= xs[n - 1]!) return ys(n - 1)
  let lo = 0,
    hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid]! <= x) lo = mid
    else hi = mid
  }
  const t = (x - xs[lo]!) / (xs[hi]! - xs[lo]!)
  return ys(lo) + t * (ys(hi) - ys(lo))
}

/** heart phase (unwrapped, 2π per beat) at time t */
export const heartPhase = (rec: HeartBreathRecord, t: number) => interp(t, rec.beats, (i) => TAU * i)
/** breath phase (unwrapped, 2π per breath) at time t */
export const breathPhase = (rec: HeartBreathRecord, t: number) => interp(t, rec.breaths, (i) => TAU * i)

/** the strobe: heart phase at each breath start that falls inside the beats */
export function strobe(rec: HeartBreathRecord): { t: number[]; theta: number[] } {
  const b = rec.beats
  const t = rec.breaths.filter((s) => s > b[0]! && s < b[b.length - 1]!)
  return { t, theta: t.map((s) => heartPhase(rec, s)) }
}

/** in-step flags for each 7-breath window */
export function stepWindows(theta: number[]): boolean[] {
  const out: boolean[] = []
  for (let a = 0; a + STEP_WINDOW <= theta.length; a++) {
    let x = 0,
      y = 0
    for (let k = a; k < a + STEP_WINDOW; k++) {
      x += Math.cos(theta[k]!)
      y += Math.sin(theta[k]!)
    }
    out.push(Math.hypot(x, y) / STEP_WINDOW >= STEP_GAMMA)
  }
  return out
}

/** least squares Δ = A + B sin θ + C cos θ over the strobe sequence */
export function fitStrobe(theta: number[]): StrobeFit {
  const n = theta.length - 1
  // normal equations, 3 × 3
  const M = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]
  const v = [0, 0, 0]
  const rows: [number, number, number][] = []
  const ys: number[] = []
  for (let j = 0; j < n; j++) {
    const th = theta[j]!,
      r: [number, number, number] = [1, Math.sin(th), Math.cos(th)],
      y = theta[j + 1]! - th
    rows.push(r)
    ys.push(y)
    for (let a = 0; a < 3; a++) {
      v[a]! += r[a]! * y
      for (let b = 0; b < 3; b++) M[a]![b]! += r[a]! * r[b]!
    }
  }
  // when θ stays at nearly one place, sin θ and cos θ are nearly constant and the pull cannot be
  // told from the mean step: report no fit then (degenerate)
  const spread = 1 - Math.hypot(M[0]![1]!, M[0]![2]!) / n
  const degenerate = spread < DEGENERATE_SPREAD
  const [A, B, C] = degenerate ? [v[0]! / n, 0, 0] : solve3(M, v)
  let ss = 0,
    mean = 0
  const e = ys.map((y, j) => y - (A + B * rows[j]![1] + C * rows[j]![2]))
  for (const x of e) mean += x / n
  for (const x of e) ss += (x - mean) ** 2
  const nu = A / TAU,
    d = TAU * Math.abs(nu - Math.round(nu))
  const w = stepWindows(theta)
  return {
    A,
    B,
    C,
    K: Math.hypot(B, C),
    nu,
    d,
    sigma: Math.sqrt(ss / n),
    n,
    frac: w.length ? w.filter(Boolean).length / w.length : 0,
    degenerate,
  }
}

function solve3(M: number[][], v: number[]): [number, number, number] {
  const a = M.map((r, i) => [...r, v[i]!])
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r
    ;[a[c], a[p]] = [a[p]!, a[c]!]
    for (let r = 0; r < 3; r++) {
      if (r === c) continue
      const f = a[r]![c]! / a[c]![c]!
      for (let k = c; k < 4; k++) a[r]![k]! -= f * a[c]![k]!
    }
  }
  return [a[0]![3]! / a[0]![0]!, a[1]![3]! / a[1]![1]!, a[2]![3]! / a[2]![2]!]
}

export type ParseResult = { ok: true; rec: HeartBreathRecord } | { ok: false; error: string }

const BEAT = /^(beat|heart|hr|r|rpeak|拍|心拍)$/i
const BREATH = /^(breath|resp|respiration|insp|呼吸|息)$/i

/**
 * Read a record from text. Each line is "kind,time" (or "time,kind"), kind being beat/拍 or
 * breath/呼吸, time in seconds. Lines that are neither (a header, blank) are skipped.
 */
export function parseRecord(text: string): ParseResult {
  const beats: number[] = [],
    breaths: number[] = []
  for (const raw of text.split(/\r?\n/)) {
    const parts = raw
      .split(/[,\t;]/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (parts.length < 2) continue
    const [a, b] = parts as [string, string]
    const kind = Number.isFinite(Number(a)) ? b : a
    const t = Number(Number.isFinite(Number(a)) ? a : b)
    if (!Number.isFinite(t)) continue
    if (BEAT.test(kind)) beats.push(t)
    else if (BREATH.test(kind)) breaths.push(t)
  }
  beats.sort((x, y) => x - y)
  breaths.sort((x, y) => x - y)
  if (beats.length < 20) return { ok: false, error: `拍が ${beats.length} 個しかありません（20 個以上必要）` }
  if (breaths.length < STEP_WINDOW + 2)
    return {
      ok: false,
      error: `呼吸の始まりが ${breaths.length} 個しかありません（${STEP_WINDOW + 2} 個以上必要）`,
    }
  const t0 = Math.min(beats[0]!, breaths[0]!)
  return { ok: true, rec: { beats: beats.map((x) => x - t0), breaths: breaths.map((x) => x - t0) } }
}
