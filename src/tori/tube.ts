import type { Shape3D } from '../components/Life/View3D'

const LIGHT = [0.38, -0.45, 0.81] as const
const SIDES = 7

export interface Strand {
  points: ArrayLike<number>
  /** r, g, b in 0..1 */
  colour: readonly [number, number, number]
  radius: number
}

/** curves drawn as round, softly lit tubes */
export function tubes(strands: Strand[]): Shape3D {
  const pos: number[] = [],
    col: number[] = []
  for (const s of strands) {
    const p = s.points,
      n = p.length / 3
    if (n < 2) continue
    const rim: number[][] = [],
      shade: number[][] = []
    let u = [0, 0, 1]
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1),
        b = Math.min(n - 1, i + 1)
      const t = [0, 1, 2].map((d) => p[3 * b + d]! - p[3 * a + d]!)
      const tl = Math.hypot(t[0]!, t[1]!, t[2]!) || 1
      for (let d = 0; d < 3; d++) t[d]! /= tl
      if (Math.abs(u[0]! * t[0]! + u[1]! * t[1]! + u[2]! * t[2]!) > 0.95) u = [1, 0, 0]
      const k = u[0]! * t[0]! + u[1]! * t[1]! + u[2]! * t[2]!
      u = u.map((v, d) => v - k * t[d]!)
      const ul = Math.hypot(u[0]!, u[1]!, u[2]!) || 1
      u = u.map((v) => v / ul)
      const w = [t[1]! * u[2]! - t[2]! * u[1]!, t[2]! * u[0]! - t[0]! * u[2]!, t[0]! * u[1]! - t[1]! * u[0]!]
      const r: number[] = [],
        h: number[] = []
      for (let q = 0; q < SIDES; q++) {
        const c = Math.cos((2 * Math.PI * q) / SIDES),
          z = Math.sin((2 * Math.PI * q) / SIDES),
          m = [0, 1, 2].map((d) => c * u[d]! + z * w[d]!)
        for (let d = 0; d < 3; d++) r.push(p[3 * i + d]! + s.radius * m[d]!)
        h.push(
          0.42 + 0.58 * Math.max(0, 0.5 + 0.5 * (m[0]! * LIGHT[0] + m[1]! * LIGHT[1] + m[2]! * LIGHT[2])),
        )
      }
      rim.push(r)
      shade.push(h)
    }
    const put = (i: number, q: number) => {
      const r = rim[i]!,
        h = shade[i]![q]!
      pos.push(r[3 * q]!, r[3 * q + 1]!, r[3 * q + 2]!)
      col.push(h * s.colour[0], h * s.colour[1], h * s.colour[2])
    }
    for (let i = 0; i + 1 < n; i++)
      for (let q = 0; q < SIDES; q++) {
        const e = (q + 1) % SIDES
        put(i, q)
        put(i + 1, q)
        put(i + 1, e)
        put(i, q)
        put(i + 1, e)
        put(i, e)
      }
  }
  return { kind: 'triangles', points: new Float32Array(pos), colors: new Float32Array(col), color: '#fff' }
}

/** the edges of the cube 0..N */
export function cube(N: number): Shape3D {
  const e: number[] = []
  for (const a of [0, N]) for (const b of [0, N]) e.push(0, a, b, N, a, b, a, 0, b, a, N, b, a, b, 0, a, b, N)
  return { kind: 'segments', points: new Float32Array(e), color: '#5b6577', opacity: 0.7 }
}

/** move a curve by whole cubes so that its middle lies inside the cube */
export function inside(p: Float32Array, N: number): Float32Array {
  const n = p.length / 3,
    out = new Float32Array(p)
  for (let d = 0; d < 3; d++) {
    let m = 0
    for (let i = 0; i < n; i++) m += p[3 * i + d]! / n
    const s = N * Math.floor(m / N)
    for (let i = 0; i < n; i++) out[3 * i + d] = p[3 * i + d]! - s
  }
  return out
}
