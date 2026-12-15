/**
 * Surfaces where a field on a periodic N³ grid equals a level (marching tetrahedra: each grid
 * cell is cut into six tetrahedra, and in each the surface is one or two flat triangles). The
 * grid wraps round, so a surface that leaves through one face of the cube comes back through the
 * opposite one. Normals come from the field's gradient, for shading.
 */

/** corners of a cell, as (di, dj, dk) */
const CORNER = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
] as const
/** six tetrahedra sharing the diagonal 0–6 */
const TETRA = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6],
] as const

export interface IsoSurface {
  /** xyz of every triangle's corners, three per triangle */
  positions: number[]
  /** unit normal at each corner (pointing towards larger values) */
  normals: number[]
}

/**
 * The surface f = level in a cube of side `size` whose lowest corner is `origin`; f is indexed
 * (k·N + j)·N + i, sampled at the cell corners i·h (h = size/N).
 */
export function isoSurface(
  f: ArrayLike<number>,
  N: number,
  level: number,
  size: number,
  origin: [number, number, number] = [0, 0, 0],
): IsoSurface {
  const h = size / N,
    at = (i: number, j: number, k: number) => ((k % N) * N + (j % N)) * N + (i % N)
  // gradient by central differences, wrapping round
  const n3 = N * N * N
  const gx = new Float32Array(n3),
    gy = new Float32Array(n3),
    gz = new Float32Array(n3)
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = at(i, j, k)
        gx[q] = f[at(i + 1, j, k)]! - f[at(i + N - 1, j, k)]!
        gy[q] = f[at(i, j + 1, k)]! - f[at(i, j + N - 1, k)]!
        gz[q] = f[at(i, j, k + 1)]! - f[at(i, j, k + N - 1)]!
      }
  const positions: number[] = [],
    normals: number[] = []
  const cq = new Array<number>(8),
    cv = new Array<number>(8)
  const edge = (i: number, j: number, k: number, a: number, b: number) => {
    const t = (level - cv[a]!) / (cv[b]! - cv[a]!)
    const A = CORNER[a]!,
      B = CORNER[b]!
    positions.push(
      origin[0] + (i + A[0] + t * (B[0] - A[0])) * h,
      origin[1] + (j + A[1] + t * (B[1] - A[1])) * h,
      origin[2] + (k + A[2] + t * (B[2] - A[2])) * h,
    )
    const qa = cq[a]!,
      qb = cq[b]!
    const nx = gx[qa]! + t * (gx[qb]! - gx[qa]!),
      ny = gy[qa]! + t * (gy[qb]! - gy[qa]!),
      nz = gz[qa]! + t * (gz[qb]! - gz[qa]!),
      len = Math.hypot(nx, ny, nz) || 1
    normals.push(nx / len, ny / len, nz / len)
  }
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let above = 0
        for (let c = 0; c < 8; c++) {
          const C = CORNER[c]!
          cq[c] = at(i + C[0], j + C[1], k + C[2])
          cv[c] = f[cq[c]!]!
          if (cv[c]! > level) above++
        }
        if (above === 0 || above === 8) continue
        for (const T of TETRA) {
          const inn = T.filter((c) => cv[c]! > level),
            out = T.filter((c) => cv[c]! <= level)
          if (inn.length === 0 || inn.length === 4) continue
          if (inn.length === 1 || inn.length === 3) {
            const [a, o] = inn.length === 1 ? [inn[0]!, out] : [out[0]!, inn]
            for (const b of o) edge(i, j, k, a, b)
          } else {
            const [a, b] = inn as [number, number],
              [c, d] = out as [number, number]
            edge(i, j, k, a, c)
            edge(i, j, k, a, d)
            edge(i, j, k, b, d)
            edge(i, j, k, a, c)
            edge(i, j, k, b, d)
            edge(i, j, k, b, c)
          }
        }
      }
  return { positions, normals }
}
