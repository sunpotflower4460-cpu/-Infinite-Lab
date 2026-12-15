import { describe, expect, it } from 'vitest'
import { newBox, readBox, setVelocity, stepBox } from '../../../src/life/box'
import { isoSurface } from '../../../src/life/iso'

const field = (N: number, f: (x: number, y: number, z: number) => [number, number, number]) => {
  const u = [0, 1, 2].map(() => new Float64Array(N ** 3))
  for (let k = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const v = f((2 * Math.PI * i) / N, (2 * Math.PI * j) / N, (2 * Math.PI * k) / N)
        for (let c = 0; c < 3; c++) u[c]![(k * N + j) * N + i] = v[c]!
      }
  return u
}

describe('vortices in a three-dimensional torus', () => {
  it('the total turning is zero in every direction, and energy is lost only to viscosity', () => {
    const s = newBox({ setup: 'random', n: 16, reynolds: 100, lo: 1, hi: 3 })
    for (let k = 0; k < 10; k++) stepBox(s)
    const a = readBox(s),
      t = s.t
    expect(Math.max(...a.total.map(Math.abs))).toBeLessThan(1e-12)
    stepBox(s, 0.005)
    const b = readBox(s)
    const dEdt = (b.energy - a.energy) / (s.t - t),
      loss = -2 * s.nu * 0.5 * (a.enstrophy + b.enstrophy)
    expect(dEdt / loss).toBeCloseTo(1, 3)
  })

  it('a one-handed (Beltrami) flow at the largest size is steady: it only fades', () => {
    // u = (A sin z + C cos y, B sin x + A cos z, C sin y + B cos x): ω = u, right-handed everywhere
    const s = setVelocity(
      newBox({ setup: 'random', n: 16, reynolds: 100 }),
      field(16, (x, y, z) => [
        Math.sin(z) + 0.4 * Math.cos(y),
        0.7 * Math.sin(x) + Math.cos(z),
        0.4 * Math.sin(y) + 0.7 * Math.cos(x),
      ]),
    )
    const r0 = readBox(s)
    expect(r0.rightShare).toBeCloseTo(1, 6)
    expect(r0.largestHanded).toBeCloseTo(1, 6)
    while (s.t < 5) stepBox(s)
    expect(readBox(s).energy / r0.energy).toBeCloseTo(Math.exp(-2 * s.nu * s.t), 6)
  })

  it('straight columns with no disturbance stay columns, with right and left exactly balanced', () => {
    const s = newBox({ setup: 'columns', n: 16, reynolds: 100, noise: 0, lo: 1, hi: 3 })
    while (s.t < 3) stepBox(s)
    const r = readBox(s)
    expect(r.threeD).toBe(0)
    expect(Math.abs(r.helicity)).toBeLessThan(1e-12)
  })

  it('the mirror image of a flow has the opposite handedness', () => {
    const s = newBox({ setup: 'random', n: 16, seed: 4, lo: 1, hi: 3 })
    const r = readBox(s)
    const N = 16,
      u = [0, 1, 2].map(() => new Float64Array(N ** 3))
    // reflect z → −z: u_z changes sign
    for (let k = 0; k < N; k++)
      for (let q = 0; q < N * N; q++)
        for (let c = 0; c < 3; c++)
          u[c]![k * N * N + q] = (c === 2 ? -1 : 1) * s.u[c]![((N - k) % N) * N * N + q]!
    const m = readBox(setVelocity(newBox({ setup: 'random', n: 16 }), u))
    expect(m.helicity).toBeCloseTo(-r.helicity, 9)
    expect(m.rightShare).toBeCloseTo(1 - r.rightShare, 9)
  })
})

describe('surfaces of a field on a periodic grid', () => {
  it('the surface of a ball lies at its radius', () => {
    const N = 24,
      size = 2 * Math.PI,
      R = 1.5,
      f = new Float32Array(N ** 3)
    for (let k = 0; k < N; k++)
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const h = size / N
          f[(k * N + j) * N + i] = R - Math.hypot(i * h - Math.PI, j * h - Math.PI, k * h - Math.PI)
        }
    const { positions, normals } = isoSurface(f, N, 0, size)
    expect(positions.length).toBeGreaterThan(300)
    expect(positions.length % 9).toBe(0)
    for (let v = 0; v < positions.length; v += 3) {
      const x = positions[v]! - Math.PI,
        y = positions[v + 1]! - Math.PI,
        z = positions[v + 2]! - Math.PI
      expect(Math.abs(Math.hypot(x, y, z) - R)).toBeLessThan(0.05)
      // normals point inwards, towards larger values
      expect(normals[v]! * x + normals[v + 1]! * y + normals[v + 2]! * z).toBeLessThan(0)
    }
  })
})
