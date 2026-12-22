import { describe, expect, it } from 'vitest'
import { curves, newWind, stepWind } from '../../../src/life/wind'

/** one vortex ring of radius R (placed here only to check the instrument) */
function ring(N: number, R: number, shift = 0) {
  const s = newWind({ N, start: 'still', gamma: 0.2, W: 0 })
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (let k = 0; k < N; k++) {
        const rho = Math.hypot(i - N / 2 + 0.4, j - N / 2 + 0.4) - R,
          z = k - N / 2 + 0.7,
          a = Math.hypot(rho, z),
          f = Math.atan2(z, rho) - Math.atan2(z, rho + 2 * R),
          m = a / Math.sqrt(a * a + 2),
          q = (((i + shift) % N) * N + ((j + shift) % N)) * N + ((k + shift) % N)
        s.re[q] = m * Math.cos(f)
        s.im[q] = m * Math.sin(f)
      }
  return s
}
const total = (s: Parameters<typeof curves>[0]) => curves(s).reduce((a, c) => a + c.length, 0)
const run = (s: ReturnType<typeof ring>, T: number) => {
  while (s.t < T - 1e-9) stepWind(s)
  return s
}

describe('small tori in a wind', () => {
  it('finds one ring with the right length, also across the glued faces', () => {
    for (const shift of [0, 16]) {
      const c = curves(ring(32, 8, shift))
      expect(c).toHaveLength(1)
      expect(c[0]!.ring).toBe(true)
      expect(c[0]!.length / (16 * Math.PI)).toBeGreaterThan(0.9)
      expect(c[0]!.length / (16 * Math.PI)).toBeLessThan(1.1)
    }
  })
  it('a ring shrinks without food; the wind feeds it one way and eats it the other way', () => {
    const at = (W: number) => {
      const s = ring(32, 7)
      s.W = W
      return total(run(s, 20))
    }
    const none = at(0),
      a = at(0.8),
      b = at(-0.8)
    expect(Math.max(a, b)).toBeGreaterThan(none)
    expect(Math.min(a, b)).toBeLessThan(none)
    expect(none).toBeLessThan(total(ring(32, 7)))
  })
  it('the wind makes no vortex where there is none', () => {
    expect(curves(run(newWind({ N: 20, start: 'still', W: 0.9 }), 40))).toHaveLength(0)
  })
})
