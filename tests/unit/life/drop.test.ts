import { describe, expect, it } from 'vitest'
import { dropDensity, newDrop, pieces, stepDrop } from '../../../src/life/drop'

const N = 32
const draw = (f: (x: number, y: number, z: number) => boolean) =>
  Float32Array.from({ length: N ** 3 }, (_, q) =>
    f(Math.floor(q / (N * N)) - 15.6, (Math.floor(q / N) % N) - 15.6, (q % N) - 15.6) ? 1 : 0,
  )
const holes = (r: Float32Array) =>
  pieces(r, N)
    .list.slice(1)
    .map((p) => p.holes)

describe('holes are counted, not judged by eye', () => {
  const torus = (x: number, y: number, z: number) => Math.hypot(Math.hypot(x, y) - 8, z) < 3
  it('ball 0, torus 1, hollow ball 0, two crossed tori 3', () => {
    expect(holes(draw((x, y, z) => Math.hypot(x, y, z) < 7))).toEqual([0])
    expect(holes(draw(torus))).toEqual([1])
    expect(holes(draw((x, y, z) => Math.abs(Math.hypot(x, y, z) - 7) < 2))).toEqual([0])
    expect(holes(draw((x, y, z) => torus(x, y, z) || torus(x, z, y)))).toEqual([3])
  })
  it('a torus lying across the glued faces is still one torus', () => {
    expect(holes(draw((x, y, z) => torus(((x + 32) % 32) - 16, y, z)))).toEqual([1])
  })
})

describe('a rod through the glued faces', () => {
  it('has one hole by the Euler number, but is reported as running through', () => {
    const p = pieces(
      draw((x, y) => Math.hypot(x, y) < 4),
      N,
    ).list[1]!
    expect([p.holes, p.wraps]).toEqual([1, true])
    const seam = pieces(
      draw((x, y, z) => Math.hypot(((x + 32) % 32) - 16, y, z) < 7),
      N,
    ).list[1]!
    expect([seam.holes, seam.wraps]).toEqual([0, false])
  })
})

describe('a drop in a wind', () => {
  it('starts as one ball, keeps its amount, and repeats exactly', () => {
    const run = () => {
      const s = newDrop({ N: 24, amount: 300, seed: 3 })
      const a = dropDensity(s).reduce((x, y) => x + y, 0)
      expect(
        pieces(dropDensity(s), 24)
          .list.slice(1)
          .map((p) => p.holes),
      ).toEqual([0])
      for (let i = 0; i < 100; i++) stepDrop(s)
      const rho = dropDensity(s)
      expect(rho.reduce((x, y) => x + y, 0) / a).toBeCloseTo(1, 4)
      return rho
    }
    expect(run()).toEqual(run())
  })
})
