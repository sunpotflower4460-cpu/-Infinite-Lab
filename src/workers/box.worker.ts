/// <reference lib="webworker" />
/**
 * Runs the three-dimensional torus (`life/box.ts`) off the main thread: one step of the cube takes
 * longer than a frame. Posts a snapshot (the z-turning, the handedness and the readings) a few
 * times a second.
 */
import { newBox, readBox, stepBox, type BoxOptions, type BoxReading } from '../life/box'

export type BoxRequest =
  { cmd: 'start'; opts: BoxOptions; end: number } | { cmd: 'pause' } | { cmd: 'resume' }

export interface BoxSnapshot {
  run: number
  t: number
  end: number
  steps: number
  N: number
  reading: BoxReading
  /** readings at t = 0, to show what is left */
  first: BoxReading
  /** ω_z and u·ω on the grid, index (k·N + j)·N + i */
  wz: Float32Array
  hel: Float32Array
  /** (t, right-handed share, share of the energy that varies along z) over time */
  history: Float32Array
  done: boolean
}

const ctx = self as unknown as DedicatedWorkerGlobalScope
const POST_MS = 250
const BUDGET_MS = 40

let s: ReturnType<typeof newBox> | undefined
let end = 0
let run = 0
let first: BoxReading | undefined
let history: number[] = []
let playing = false
let timer: ReturnType<typeof setTimeout> | undefined
let lastPost = 0

function post(done: boolean): void {
  if (!s || !first) return
  const N = s.N,
    n3 = N * N * N,
    reading = readBox(s)
  const wz = new Float32Array(n3),
    hel = new Float32Array(n3)
  for (let q = 0; q < n3; q++) {
    wz[q] = s.w[2]![q]!
    hel[q] = s.u[0]![q]! * s.w[0]![q]! + s.u[1]![q]! * s.w[1]![q]! + s.u[2]![q]! * s.w[2]![q]!
  }
  history.push(s.t, reading.rightShare, reading.threeD)
  const h = Float32Array.from(history)
  const msg: BoxSnapshot = {
    run,
    t: s.t,
    end,
    steps: s.steps,
    N,
    reading,
    first,
    wz,
    hel,
    history: h,
    done,
  }
  ctx.postMessage(msg, [wz.buffer, hel.buffer, h.buffer])
}

function tick(): void {
  timer = undefined
  if (!s || !playing) return
  const t0 = performance.now()
  while (s.t < end - 1e-9 && performance.now() - t0 < BUDGET_MS) stepBox(s)
  const done = s.t >= end - 1e-9
  if (done || performance.now() - lastPost > POST_MS) {
    lastPost = performance.now()
    post(done)
  }
  if (done) playing = false
  else timer = setTimeout(tick, 0)
}

ctx.onmessage = (e: MessageEvent<BoxRequest>) => {
  const m = e.data
  if (m.cmd === 'start') {
    if (timer) clearTimeout(timer)
    run++
    s = newBox(m.opts)
    end = m.end
    first = readBox(s)
    history = []
    playing = true
    lastPost = performance.now()
    post(false)
    timer = setTimeout(tick, 0)
  } else if (m.cmd === 'pause') playing = false
  else if (m.cmd === 'resume' && s && s.t < end - 1e-9) {
    playing = true
    if (!timer) timer = setTimeout(tick, 0)
  }
}
