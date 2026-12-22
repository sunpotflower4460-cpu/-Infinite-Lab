/**
 * A drop in a wind: two superfluids that do not mix, in a cube whose opposite faces are glued.
 *
 *   F₁ = −½∇²ψ + (|ψ|² + G|φ|² − 1)ψ    ∂ψ/∂t = −iF₁ − γ(F₁ + iW ∂ψ/∂z)    outer fluid, touched by the wind
 *   F₂ = −½∇²φ + (|φ|² + G|ψ|² − 1)φ    ∂φ/∂t = −iF₂                        the drop; its amount never changes
 *
 * Start: one round drop at rest. No hole, no vortex, no ring; nothing in the law mentions a torus,
 * a size, a count or a division. The holes are counted afterwards from the Euler number.
 * Same law as Aeterna-Genesis research/campaigns/20261222-filled-rings/solver.c.
 */
import { rng } from './plane'

export const DROP_DT = 0.1
/** repulsion between the two fluids (more than 1: they separate) */
export const G = 1.5
/** density of the drop's fluid above which a cell counts as drop */
export const LEVEL = 0.3
const GAMMA = 0.2

export interface Drop {
  N: number
  /** re ψ, im ψ, re φ, im φ; index (x·N + y)·N + z */
  f: Float64Array[]
  t: number
  W: number
  work: Float64Array[][]
}

export interface Piece {
  cells: number
  /** holes that go right through: ball 0, torus 1 */
  holes: number
  /** runs right through the glued faces (or meets itself there): not a torus lying in the space */
  wraps: boolean
  /** middle of the piece, unfolded across the glued faces */
  middle: [number, number, number]
}

export function newDrop(o: { N?: number; amount?: number; seed?: number; W?: number }): Drop {
  const N = o.N ?? 40,
    n3 = N ** 3,
    amount = o.amount ?? 1000,
    r = rng(o.seed ?? 1),
    mk = () => Array.from({ length: 4 }, () => new Float64Array(n3))
  const s: Drop = { N, f: mk(), t: 0, W: o.W ?? 0.7, work: [mk(), mk(), mk()] }
  const c = [N / 2 + r(), N / 2 + r(), N / 2 + r()],
    R = Math.cbrt((3 * amount) / (4 * Math.PI))
  let sum = 0
  for (let q = 0; q < n3; q++) {
    const x = Math.floor(q / (N * N)) - c[0]!,
      y = (Math.floor(q / N) % N) - c[1]!,
      z = (q % N) - c[2]!
    const d = 0.5 * (1 - Math.tanh(Math.hypot(x, y, z) - R)),
      m = 0.02 * Math.sqrt(-Math.log(1 - r())),
      a = 2 * Math.PI * r()
    s.f[0]![q] = Math.sqrt(1 - d) + m * Math.cos(a)
    s.f[1]![q] = m * Math.sin(a)
    s.f[2]![q] = Math.sqrt(d)
    sum += d
  }
  const k = Math.sqrt(amount / sum)
  for (let q = 0; q < n3; q++) s.f[2]![q]! *= k
  return s
}

function slope(s: Drop, f: Float64Array[], out: Float64Array[]): void {
  const { N } = s,
    [a, b, c, d] = f as [Float64Array, Float64Array, Float64Array, Float64Array],
    [oa, ob, oc, od] = out as [Float64Array, Float64Array, Float64Array, Float64Array]
  // zero net flow of the outer fluid: the phase per bond that cancels its mean current
  let sr = 0,
    si = 0
  for (let q = 0; q < a.length; q++) {
    const u = q % N === N - 1 ? q - N + 1 : q + 1
    sr += a[q]! * a[u]! + b[q]! * b[u]!
    si += a[q]! * b[u]! - b[q]! * a[u]!
  }
  const m = Math.hypot(sr, si) || 1,
    ca = sr / m,
    sa = si / m,
    w = 0.5 * s.W
  for (let i = 0; i < N; i++) {
    const ip = ((i + 1) % N) * N * N,
      im = ((i + N - 1) % N) * N * N
    for (let j = 0; j < N; j++) {
      const row = (i * N + j) * N,
        x1 = ip + j * N,
        x0 = im + j * N,
        y1 = (i * N + ((j + 1) % N)) * N,
        y0 = (i * N + ((j + N - 1) % N)) * N
      for (let k = 0; k < N; k++) {
        const u = row + (k + 1 === N ? 0 : k + 1),
          v = row + (k ? k - 1 : N - 1),
          q = row + k
        const A = a[q]!,
          B = b[q]!,
          C = c[q]!,
          D = d[q]!,
          r1 = A * A + B * B,
          r2 = C * C + D * D
        const ur = a[u]! * ca + b[u]! * sa,
          ui = b[u]! * ca - a[u]! * sa,
          vr = a[v]! * ca - b[v]! * sa,
          vi = b[v]! * ca + a[v]! * sa
        const p1 = r1 + G * r2 - 1,
          p2 = r2 + G * r1 - 1
        const fr = -0.5 * (a[x1 + k]! + a[x0 + k]! + a[y1 + k]! + a[y0 + k]! + ur + vr - 6 * A) + p1 * A
        const fi = -0.5 * (b[x1 + k]! + b[x0 + k]! + b[y1 + k]! + b[y0 + k]! + ui + vi - 6 * B) + p1 * B
        oa[q] = fi - GAMMA * (fr - w * (ui - vi))
        ob[q] = -fr - GAMMA * (fi + w * (ur - vr))
        oc[q] = -0.5 * (d[x1 + k]! + d[x0 + k]! + d[y1 + k]! + d[y0 + k]! + d[u]! + d[v]! - 6 * D) + p2 * D
        od[q] = 0.5 * (c[x1 + k]! + c[x0 + k]! + c[y1 + k]! + c[y0 + k]! + c[u]! + c[v]! - 6 * C) - p2 * C
      }
    }
  }
}

/** one fourth-order Runge–Kutta step */
export function stepDrop(s: Drop): void {
  const [k, tmp, acc] = s.work as [Float64Array[], Float64Array[], Float64Array[]],
    n3 = s.N ** 3
  slope(s, s.f, k)
  for (let r = 0; r < 4; r++) {
    const w = r === 0 || r === 3 ? 1 : 2,
      c = r === 2 ? DROP_DT : DROP_DT / 2
    for (let m = 0; m < 4; m++) {
      const A = acc[m]!,
        K = k[m]!,
        T = tmp[m]!,
        F = s.f[m]!
      if (r === 0) for (let q = 0; q < n3; q++) A[q] = K[q]!
      else for (let q = 0; q < n3; q++) A[q]! += w * K[q]!
      if (r < 3) for (let q = 0; q < n3; q++) T[q] = F[q]! + c * K[q]!
    }
    if (r < 3) slope(s, tmp, k)
  }
  for (let m = 0; m < 4; m++) {
    const F = s.f[m]!,
      A = acc[m]!
    for (let q = 0; q < n3; q++) F[q]! += (DROP_DT / 6) * A[q]!
  }
  s.t += DROP_DT
}

/** density of the drop's fluid */
export function dropDensity(s: Drop): Float32Array {
  const c = s.f[2]!,
    d = s.f[3]!
  return Float32Array.from(c, (v, q) => v * v + d[q]! * d[q]!)
}

interface Labels {
  lab: Int32Array
  size: number[]
  wraps: boolean[]
  middle: [number, number, number][]
}

/**
 * Connected parts of the cells with `inside[q]` equal to `want`, on the glued grid; labels from 1.
 * Each part is unfolded as it is walked: reaching a cell at two different places means it wraps.
 */
function label(inside: Uint8Array, want: number, N: number, corners: boolean): Labels {
  const lab = new Int32Array(inside.length),
    at = new Int16Array(3 * inside.length),
    out: Labels = { lab, size: [0], wraps: [false], middle: [[0, 0, 0]] },
    stack: number[] = []
  const near: [number, number, number][] = []
  for (let a = -1; a < 2; a++)
    for (let b = -1; b < 2; b++)
      for (let c = -1; c < 2; c++) {
        const n = Math.abs(a) + Math.abs(b) + Math.abs(c)
        if (n && (corners || n === 1)) near.push([a, b, c])
      }
  const mod = (v: number) => ((v % N) + N) % N
  for (let q0 = 0; q0 < inside.length; q0++) {
    if (inside[q0] !== want || lab[q0]) continue
    const id = out.size.length,
      m: [number, number, number] = [0, 0, 0]
    let n = 0,
      wraps = false
    lab[q0] = id
    at.set([Math.floor(q0 / (N * N)), Math.floor(q0 / N) % N, q0 % N], 3 * q0)
    stack.push(q0)
    while (stack.length) {
      const q = stack.pop()!,
        x = at[3 * q]!,
        y = at[3 * q + 1]!,
        z = at[3 * q + 2]!
      n++
      m[0] += x
      m[1] += y
      m[2] += z
      for (const [a, b, c] of near) {
        const u = (mod(x + a) * N + mod(y + b)) * N + mod(z + c)
        if (inside[u] !== want) continue
        if (!lab[u]) {
          lab[u] = id
          at[3 * u] = x + a
          at[3 * u + 1] = y + b
          at[3 * u + 2] = z + c
          stack.push(u)
        } else if (at[3 * u] !== x + a || at[3 * u + 1] !== y + b || at[3 * u + 2] !== z + c) wraps = true
      }
    }
    out.size.push(n)
    out.wraps.push(wraps)
    out.middle.push([m[0] / n, m[1] / n, m[2] / n])
  }
  return out
}

/**
 * The separate pieces of a region and the holes through each. For a region made of closed cubes,
 * corners − edges + faces − cubes = 1 − holes + cavities (Euler), so holes are counted, not judged.
 */
export function pieces(rho: ArrayLike<number>, N: number, level = LEVEL): { lab: Int32Array; list: Piece[] } {
  const inside = new Uint8Array(N ** 3)
  for (let q = 0; q < inside.length; q++) inside[q] = rho[q]! > level ? 1 : 0
  const { lab, size, wraps, middle } = label(inside, 1, N, true),
    chi = new Array<number>(size.length).fill(0)
  for (let q = 0; q < inside.length; q++) {
    const x = Math.floor(q / (N * N)),
      y = Math.floor(q / N) % N,
      z = q % N
    // the eight kinds of cell at this site: `span` says along which axes it extends
    for (let span = 0; span < 8; span++) {
      const across = 7 - span
      let l = 0
      for (let m = 0; m < 8 && !l; m++) {
        if (m & ~across) continue
        l =
          lab[
            (((x - (m & 1) + N) % N) * N + ((y - ((m >> 1) & 1) + N) % N)) * N +
              ((z - ((m >> 2) & 1) + N) % N)
          ]!
      }
      if (l) chi[l]! += ((span & 1) + ((span >> 1) & 1) + ((span >> 2) & 1)) % 2 ? -1 : 1
    }
  }
  // sealed bubbles inside a piece: background parts other than the largest
  const cav = new Array<number>(size.length).fill(0),
    out = label(inside, 0, N, false),
    big = out.size.indexOf(Math.max(...out.size)),
    seen = new Set([0, big])
  for (let q = 0; q < inside.length; q++) {
    const o = out.lab[q]!
    if (seen.has(o)) continue
    seen.add(o)
    const x = Math.floor(q / (N * N))
    cav[lab[((x + N - 1) % N) * N * N + (q % (N * N))]!]! += 1
  }
  return {
    lab,
    list: size.map((n, i) => ({
      cells: n,
      holes: i ? 1 + cav[i]! - chi[i]! : 0,
      wraps: wraps[i]!,
      middle: middle[i]!,
    })),
  }
}
