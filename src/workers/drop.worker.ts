/// <reference lib="webworker" />
/** Runs the drop in a wind (`life/drop.ts`) off the main thread and posts its surface, coloured by holes. */
import { DROP_DT, dropDensity, LEVEL, newDrop, pieces, stepDrop, type Drop } from '../life/drop'
import { isoSurface } from '../life/iso'

export type DropRequest =
  | { cmd: 'start'; seed: number; W: number; amount: number }
  | { cmd: 'set'; W: number }
  | { cmd: 'play'; on: boolean }

export interface DropSnapshot {
  t: number
  /** holes through each piece that is large enough to count; −1: it runs through the glued faces */
  holes: number[]
  points: Float32Array
  colors: Float32Array
  /** amount of the drop's fluid now / at the start */
  kept: number
}

const ctx = self as unknown as DedicatedWorkerGlobalScope
const EVERY = 2
/** cells below which a piece is not counted */
const LEAST = 60
const BALL = [0.86, 0.66, 0.36],
  TORUS = [0.74, 0.36, 0.95],
  MANY = [0.35, 0.68, 0.8],
  THROUGH = [0.5, 0.53, 0.6]
const LIGHT = [0.38, -0.45, 0.81]
let s: Drop | undefined
let first = 1
let playing = false
let timer: ReturnType<typeof setTimeout> | undefined
let due = 0

function post(): void {
  if (!s) return
  const N = s.N,
    raw = dropDensity(s),
    amount = raw.reduce((a, b) => a + b, 0)
  if (s.t === 0) first = amount
  // carry the largest piece to the middle of the picture, and put z last as the surface finder wants it
  const found = pieces(raw, N),
    main = found.list.reduce((a, b) => (b.cells > a.cells ? b : a)),
    o = main.middle.map((m) => ((Math.round(m + N / 2) % N) + N) % N)
  const rho = new Float32Array(raw.length),
    lab = new Int32Array(raw.length)
  for (let x = 0; x < N; x++)
    for (let y = 0; y < N; y++)
      for (let z = 0; z < N; z++) {
        const to = (z * N + y) * N + x,
          from = (((x + o[0]!) % N) * N + ((y + o[1]!) % N)) * N + ((z + o[2]!) % N)
        rho[to] = raw[from]!
        lab[to] = found.lab[from]!
      }
  const { list } = found,
    iso = isoSurface(rho, N, LEVEL, N),
    colors = new Float32Array(iso.positions.length)
  for (let p = 0; p < iso.positions.length; p += 3) {
    const [x, y, z] = [iso.positions[p]!, iso.positions[p + 1]!, iso.positions[p + 2]!]
    let l = 0
    for (let m = 0; m < 8 && !l; m++)
      l =
        lab[
          (((Math.floor(z) + (m >> 2)) % N) * N + ((Math.floor(y) + ((m >> 1) & 1)) % N)) * N +
            ((Math.floor(x) + (m & 1)) % N)
        ]!
    const h = list[l]!.holes,
      c = list[l]!.wraps ? THROUGH : h === 1 ? TORUS : h === 0 ? BALL : MANY
    // normals point towards larger density, that is, inwards
    const lit = -(
      iso.normals[p]! * LIGHT[0]! +
      iso.normals[p + 1]! * LIGHT[1]! +
      iso.normals[p + 2]! * LIGHT[2]!
    )
    for (let a = 0; a < 3; a++) colors[p + a] = c[a]! * (0.32 + 0.68 * Math.max(0, 0.5 + 0.5 * lit))
  }
  const msg: DropSnapshot = {
    t: s.t,
    holes: list.filter((x, i) => i && x.cells >= LEAST).map((x) => (x.wraps ? -1 : x.holes)),
    points: Float32Array.from(iso.positions),
    colors,
    kept: amount / first,
  }
  ctx.postMessage(msg, [msg.points.buffer, msg.colors.buffer])
}

function tick(): void {
  timer = undefined
  if (!s || !playing) return
  const t0 = performance.now()
  while (performance.now() - t0 < 40 && s.t < due - DROP_DT / 2) stepDrop(s)
  if (s.t >= due - DROP_DT / 2) {
    due += EVERY
    post()
  }
  timer = setTimeout(tick, 0)
}

ctx.onmessage = (e: MessageEvent<DropRequest>) => {
  const m = e.data
  if (m.cmd === 'start') {
    s = newDrop({ N: 48, seed: m.seed, W: m.W, amount: m.amount })
    due = EVERY
    playing = true
    post()
  } else if (m.cmd === 'set') {
    if (s) s.W = m.W
  } else playing = m.on
  if (playing && !timer) timer = setTimeout(tick, 0)
}
