/// <reference lib="webworker" />
/** Runs the wind-fed superfluid (`life/wind.ts`) off the main thread and posts its vortex curves. */
import { curves, newWind, stepWind, type Curve, type Wind } from '../life/wind'

export type WindRequest =
  | { cmd: 'start'; seed: number; W: number; jet: number }
  | { cmd: 'set'; W: number; jet: number }
  | { cmd: 'play'; on: boolean }

export interface WindSnapshot {
  t: number
  N: number
  curves: Curve[]
  /** (t, number of rings, total vortex length, wind) over time */
  history: Float32Array
}

const ctx = self as unknown as DedicatedWorkerGlobalScope
const EVERY = 2
let s: Wind | undefined
let history: number[] = []
let playing = false
let timer: ReturnType<typeof setTimeout> | undefined
let due = 0

function post(): void {
  if (!s) return
  const c = curves(s)
  if (s.t >= 20)
    history.push(
      s.t,
      c.reduce((a, x) => a + (x.ring ? 1 : 0), 0),
      c.reduce((a, x) => a + x.length, 0),
      s.W,
    )
  if (history.length > 4 * 3000) history = history.slice(-4 * 3000)
  // at the very start the noise is one dense tangle; it is counted but not sent for drawing
  const msg: WindSnapshot = { t: s.t, N: s.N, curves: s.t < 20 ? [] : c, history: Float32Array.from(history) }
  ctx.postMessage(msg)
}

function tick(): void {
  timer = undefined
  if (!s || !playing) return
  const t0 = performance.now()
  while (performance.now() - t0 < 40 && s.t < due - 1e-9) stepWind(s)
  if (s.t >= due - 1e-9) {
    due += EVERY
    post()
  }
  timer = setTimeout(tick, 0)
}

ctx.onmessage = (e: MessageEvent<WindRequest>) => {
  const m = e.data
  if (m.cmd === 'start') {
    s = newWind({ seed: m.seed, W: m.W, jet: m.jet })
    history = []
    due = EVERY
    playing = true
    post()
  } else if (m.cmd === 'set') {
    if (s) {
      s.W = m.W
      s.jet = m.jet
    }
  } else playing = m.on
  if (playing && !timer) timer = setTimeout(tick, 0)
}
