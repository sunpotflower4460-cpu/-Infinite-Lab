/**
 * Small tori in a wind: a superfluid (Gross–Pitaevskii equation) in a cube whose opposite faces are
 * glued, touched everywhere by a warm bath that streams past it at speed W along z.
 *
 *   ∂ψ/∂t = −i Fψ − γ (Fψ + i W(x,y) ∂ψ/∂z),   Fψ = −½∇²ψ + (|ψ|² − 1)ψ
 *
 * The bath is the only food. Nothing in the law mentions a vortex, a ring, a size or a count.
 * The net flow through the cube is held at zero, as in a channel with closed ends (`hop`).
 * Same law and measurement as Aeterna-Genesis research/campaigns/20261222-vortex-lineage/solver.c.
 *
 * The rings are found afterwards: the phase of ψ turns once around a vortex line, so the squares of
 * the grid pierced by a line are known, and joining them cube by cube gives the closed curves.
 */
import { rng } from './plane'

export type WindStart = 'white' | 'still'

export interface Wind {
  N: number
  re: Float64Array
  im: Float64Array
  t: number
  W: number
  gamma: number
  /** width of the central channel the wind blows through; 0: everywhere */
  jet: number
  /** work arrays */
  k: Float64Array[]
  prof: Float64Array
}

export interface Curve {
  /** x, y, z triples, unfolded across the glued faces, grid units */
  points: Float32Array
  /** closes on itself inside the space (a small torus), rather than running round the whole cube */
  ring: boolean
  length: number
}

export const DT = 0.1
/** shortest smoothed length counted as a ring */
export const RING_MIN = 18

export function newWind(o: {
  N?: number
  start?: WindStart
  seed?: number
  W?: number
  gamma?: number
  jet?: number
}): Wind {
  const N = o.N ?? 40,
    n3 = N ** 3,
    r = rng(o.seed ?? 1)
  const s: Wind = {
    N,
    re: new Float64Array(n3),
    im: new Float64Array(n3),
    t: 0,
    W: o.W ?? 0.9,
    gamma: o.gamma ?? 0.2,
    jet: o.jet ?? 0,
    k: Array.from({ length: 6 }, () => new Float64Array(n3)),
    prof: new Float64Array(N * N),
  }
  const a = o.start === 'still' ? 0.1 : 0.01
  for (let q = 0; q < n3; q++) {
    const m = a * Math.sqrt(-Math.log(1 - r())),
      f = 2 * Math.PI * r()
    s.re[q] = (o.start === 'still' ? 1 : 0) + m * Math.cos(f)
    s.im[q] = m * Math.sin(f)
  }
  return s
}

function slope(s: Wind, re: Float64Array, im: Float64Array, kr: Float64Array, ki: Float64Array): void {
  const { N, gamma } = s
  // zero net flow: the phase per bond that cancels the mean current
  let sr = 0,
    si = 0
  for (let q = 0; q < N ** 3; q++) {
    const u = q % N === N - 1 ? q - N + 1 : q + 1
    sr += re[q]! * re[u]! + im[q]! * im[u]!
    si += re[q]! * im[u]! - im[q]! * re[u]!
  }
  const m = Math.hypot(sr, si) || 1,
    ca = sr / m,
    sa = si / m
  for (let i = 0; i < N; i++) {
    const ip = ((i + 1) % N) * N * N,
      im1 = ((i + N - 1) % N) * N * N
    for (let j = 0; j < N; j++) {
      const c = (i * N + j) * N,
        a = ip + j * N,
        b = im1 + j * N,
        d = (i * N + ((j + 1) % N)) * N,
        e = (i * N + ((j + N - 1) % N)) * N,
        w = 0.5 * s.W * s.prof[i * N + j]!
      for (let k = 0; k < N; k++) {
        const u = c + (k + 1 === N ? 0 : k + 1),
          v = c + (k ? k - 1 : N - 1),
          q = c + k
        const ur = re[u]! * ca + im[u]! * sa,
          ui = im[u]! * ca - re[u]! * sa,
          vr = re[v]! * ca - im[v]! * sa,
          vi = im[v]! * ca + re[v]! * sa,
          x = re[q]!,
          y = im[q]!,
          p = x * x + y * y - 1
        const fr = -0.5 * (re[a + k]! + re[b + k]! + re[d + k]! + re[e + k]! + ur + vr - 6 * x) + p * x
        const fi = -0.5 * (im[a + k]! + im[b + k]! + im[d + k]! + im[e + k]! + ui + vi - 6 * y) + p * y
        kr[q] = fi - gamma * (fr - w * (ui - vi))
        ki[q] = -fr - gamma * (fi + w * (ur - vr))
      }
    }
  }
}

/** one fourth-order Runge–Kutta step */
export function stepWind(s: Wind): void {
  const { re, im } = s,
    n3 = re.length,
    N = s.N
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      s.prof[i * N + j] =
        s.jet > 0 ? Math.exp(-((i - N / 2) ** 2 + (j - N / 2) ** 2) / (2 * s.jet * s.jet)) : 1
  const [kr, ki, tr, ti, ar, ai] = s.k as [
    Float64Array,
    Float64Array,
    Float64Array,
    Float64Array,
    Float64Array,
    Float64Array,
  ]
  slope(s, re, im, kr, ki)
  for (let r = 0; r < 4; r++) {
    const w = r === 0 || r === 3 ? 1 : 2
    for (let q = 0; q < n3; q++) {
      ar[q] = (r ? ar[q]! : 0) + w * kr[q]!
      ai[q] = (r ? ai[q]! : 0) + w * ki[q]!
    }
    if (r === 3) break
    const c = r === 2 ? DT : DT / 2
    for (let q = 0; q < n3; q++) {
      tr[q] = re[q]! + c * kr[q]!
      ti[q] = im[q]! + c * ki[q]!
    }
    slope(s, tr, ti, kr, ki)
  }
  for (let q = 0; q < n3; q++) {
    re[q] = re[q]! + (DT / 6) * ar[q]!
    im[q] = im[q]! + (DT / 6) * ai[q]!
  }
  s.t += DT
}

const wrap = (d: number) => d - 2 * Math.PI * Math.round(d / (2 * Math.PI))

/** the vortex lines of the present state, as closed curves (measured; never fed back) */
export function curves(s: Pick<Wind, 'N' | 're' | 'im'>): Curve[] {
  const { N } = s,
    n3 = N ** 3,
    th = new Float64Array(n3)
  for (let q = 0; q < n3; q++) th[q] = Math.atan2(s.im[q]!, s.re[q]!)
  const id = (i: number, j: number, k: number) => ((i % N) * N + (j % N)) * N + (k % N)
  const face = new Int8Array(3 * n3)
  const turn = (a: number, b: number, c: number, d: number) =>
    Math.round(
      (wrap(th[b]! - th[a]!) + wrap(th[c]! - th[b]!) + wrap(th[d]! - th[c]!) + wrap(th[a]! - th[d]!)) /
        (2 * Math.PI),
    )
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (let k = 0; k < N; k++) {
        const q = id(i, j, k),
          x = id(i + 1, j, k),
          y = id(i, j + 1, k),
          z = id(i, j, k + 1)
        face[3 * q] = turn(q, y, id(i, j + 1, k + 1), z)
        face[3 * q + 1] = turn(q, z, id(i + 1, j, k + 1), x)
        face[3 * q + 2] = turn(q, x, id(i + 1, j + 1, k), y)
      }
  // through every small cube a line goes in by one face and out by another
  const next = new Int32Array(3 * n3).fill(-1)
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (let k = 0; k < N; k++) {
        const q = id(i, j, k),
          hi = [id(i + 1, j, k), id(i, j + 1, k), id(i, j, k + 1)],
          into: number[] = [],
          out: number[] = []
        for (let d = 0; d < 3; d++) {
          const a = face[3 * q + d]!,
            b = face[3 * hi[d]! + d]!
          if (a > 0) into.push(3 * q + d)
          else if (a < 0) out.push(3 * q + d)
          if (b > 0) out.push(3 * hi[d]! + d)
          else if (b < 0) into.push(3 * hi[d]! + d)
        }
        for (const f of into) {
          if (!out.length) break
          const same = out.findIndex((g) => g % 3 === f % 3)
          next[f] = out.splice(same < 0 ? 0 : same, 1)[0]!
        }
      }
  const seen = new Uint8Array(3 * n3),
    res: Curve[] = []
  const near = (a: number, b: number) => b + (a - b - N * Math.round((a - b) / N))
  for (let f0 = 0; f0 < 3 * n3; f0++) {
    if (!face[f0] || seen[f0]) continue
    const p: number[] = []
    let f = f0,
      closed = false
    while (f >= 0 && !seen[f]) {
      seen[f] = 1
      const c = (f / 3) | 0,
        d = f % 3,
        m = p.length,
        at = [
          ((c / N / N) | 0) + (d === 0 ? 0 : 0.5),
          (((c / N) | 0) % N) + (d === 1 ? 0 : 0.5),
          (c % N) + (d === 2 ? 0 : 0.5),
        ]
      for (let a = 0; a < 3; a++) p.push(m ? near(at[a]!, p[m - 3 + a]!) : at[a]!)
      f = next[f]!
      if (f === f0) closed = true
    }
    const m = p.length
    let ring = closed
    for (let a = 0; a < 3; a++) if (Math.abs(near(p[a]!, p[m - 3 + a]!) - p[a]!) > 0.5) ring = false
    const sm = smooth(p, closed && ring)
    let length = 0
    for (let q = 3; q < sm.length; q += 3)
      length += Math.hypot(sm[q]! - sm[q - 3]!, sm[q + 1]! - sm[q - 2]!, sm[q + 2]! - sm[q - 1]!)
    res.push({ points: sm, ring: ring && length >= RING_MIN, length })
  }
  return res
}

/** running mean of 5 points: takes the staircase of the grid out of the curve */
function smooth(p: number[], loop: boolean): Float32Array {
  const n = p.length / 3
  if (n < 10) return Float32Array.from(p)
  const m = loop ? n + 1 : n - 4,
    out = new Float32Array(3 * m)
  for (let q = 0; q < m; q++)
    for (let a = 0; a < 3; a++) {
      let v = 0
      for (let w = 0; w < 5; w++) v += p[3 * ((q + w) % n) + a]!
      out[3 * q + a] = v / 5
    }
  return out
}
