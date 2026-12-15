import { describe, expect, it } from 'vitest'
import {
  adlerStep,
  beatPeriod,
  criticalPoints,
  curvatureSplit,
  randomFlow,
  seedFlow,
} from '../../../src/life/yinyang'

const grid = (N: number, f: (u: number, v: number) => number) => {
  const a = new Float64Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) a[j * N + i] = f((2 * Math.PI * i) / N, (2 * Math.PI * j) / N)
  return a
}

describe("the torus's yin and yang", () => {
  it('the outer half bends by +4π and the inner half by −4π, whatever the thickness', () => {
    for (const R of [3, 2, 1.3, 1]) {
      const { outer, inner } = curvatureSplit(R, 1)
      expect(outer / Math.PI).toBeCloseTo(4, 6)
      expect(inner / Math.PI).toBeCloseTo(-4, 6)
    }
  })

  it('turning centres and saddles are equally many, for any flow', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const cp = criticalPoints(randomFlow(128, seed), 128)
      const centres = cp.filter((c) => c.index === 1).length,
        saddles = cp.filter((c) => c.index === -1).length
      expect(centres).toBeGreaterThan(2)
      expect(centres).toBe(saddles)
    }
  })

  it('inside each half the counts need not match for any flow, though the whole torus always does', () => {
    let broken = 0
    for (let seed = 1; seed <= 8; seed++) {
      const cps = criticalPoints(randomFlow(128, seed), 128)
      const net = (h: number) => cps.filter((p) => p.half === h).reduce((a, p) => a + p.index, 0)
      expect(net(1) + net(-1)).toBe(0)
      if (net(1) !== 0) broken++
    }
    expect(broken).toBeGreaterThan(0)
  })

  it('in the 1:1 split each half holds one centre and one saddle, the saddle behind the other eye', () => {
    const N = 128
    const cp = criticalPoints(
      grid(N, (u, v) => seedFlow(u, v)),
      N,
    )
    for (const half of [1, -1]) {
      const own = cp.filter((c) => c.half === half)
      expect(own.filter((c) => c.index === 1)).toHaveLength(1)
      expect(own.filter((c) => c.index === -1)).toHaveLength(1)
    }
    const pos = (c: (typeof cp)[number]) => [(2 * Math.PI * (c.i + 0.5)) / N, (2 * Math.PI * (c.j + 0.5)) / N]
    const near = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.1
    const yangEye = cp.find((c) => c.half === 1 && c.index === 1)!,
      yinSaddle = cp.find((c) => c.half === -1 && c.index === -1)!
    const [ue, ve] = pos(yangEye),
      [us, vs] = pos(yinSaddle)
    // the yang eye sits on top of the tube (v = π/2), the yin saddle right under it (v = 3π/2)
    expect(near(ue!, us!)).toBe(true)
    expect(near(ve!, Math.PI / 2)).toBe(true)
    expect(near(vs!, (3 * Math.PI) / 2)).toBe(true)
  })

  it('two rhythms lock when the coupling is strong enough, and beat with period 2π/√(Δω² − K²) when not', () => {
    let phi = 0
    for (let k = 0; k < 4000; k++) phi = adlerStep(phi, 0.6, 1, 0.01)
    expect(phi).toBeCloseTo(Math.asin(0.6), 6)
    for (const dw of [1.05, 1.5, 3]) {
      let p = 0,
        t = 0
      const slips: number[] = []
      while (slips.length < 4) {
        const q = adlerStep(p, dw, 1, 0.001)
        t += 0.001
        if (Math.floor(q / (2 * Math.PI) + 0.25) > Math.floor(p / (2 * Math.PI) + 0.25)) slips.push(t)
        p = q
      }
      expect((slips[3]! - slips[1]!) / 2 / beatPeriod(dw, 1)).toBeCloseTo(1, 3)
    }
  })
})
