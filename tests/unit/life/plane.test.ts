import { describe, expect, it } from 'vitest'
import { newPlane, readPlane, stepPlane, type PlaneOptions } from '../../../src/life/plane'

// a coarse grid keeps these fast; the room runs 128 × 128
const run = (o: PlaneOptions, T: number) => {
  const s = newPlane({ n: 64, ...o })
  const r0 = readPlane(s)
  let peak = r0.gammaPlus,
    worstTotal = 0
  while (s.t < T - 1e-9) {
    stepPlane(s)
    const r = readPlane(s)
    peak = Math.max(peak, r.gammaPlus)
    worstTotal = Math.max(worstTotal, Math.abs(r.total))
  }
  return { s, r0, r: readPlane(s), peak, worstTotal }
}

describe('vortices on a flat torus', () => {
  it('the total rotation on the closed surface is zero', () => {
    for (const o of [{ setup: 'pair' }, { setup: 'collide' }, { setup: 'many' }] as const) {
      const { r0, worstTotal } = run(o, 6)
      expect(Math.abs(r0.total)).toBeLessThan(1e-9)
      expect(worstTotal).toBeLessThan(1e-9)
    }
  })

  it('the + rotation only ever shrinks, once the grid resolves the thin filaments', () => {
    // on the room's grid at Re 4000 it wobbles up by up to 2 % in the first seconds; at 256 it
    // does not. Here: the room's grid at a viscosity it resolves.
    const { r0, peak } = run({ setup: 'pair', n: 128, reynolds: 1000 }, 3)
    expect(peak / r0.gammaPlus).toBeLessThan(1.001)
  }, 60000)

  it('a + and − pair travels on, and a wider pair cancels less than a close one', () => {
    const close = run({ setup: 'pair', spacing: 2 }, 20)
    const wide = run({ setup: 'pair', spacing: 5 }, 20)
    const kept = (x: typeof close) => x.r.gammaPlus / x.r0.gammaPlus
    expect(close.r.countPlus).toBe(1)
    expect(close.r.countMinus).toBe(1)
    expect(kept(wide)).toBeGreaterThan(0.95)
    expect(kept(close)).toBeLessThan(kept(wide) - 0.1)
  })

  it('two pairs that meet exchange partners and all four survive', () => {
    const { s, r, r0 } = run({ setup: 'collide' }, 9)
    expect(s.exchanges).toBeGreaterThanOrEqual(2)
    expect(r.countPlus).toBe(2)
    expect(r.countMinus).toBe(2)
    expect(r.gammaPlus / r0.gammaPlus).toBeGreaterThan(0.85)
  }, 60000)

  it('random small vortices merge into one + and one − filling the torus', () => {
    const { r, r0 } = run({ setup: 'many' }, 60)
    expect(r0.countPlus + r0.countMinus).toBeGreaterThan(20)
    expect(r.countPlus).toBe(1)
    expect(r.countMinus).toBe(1)
    expect(r.largest).toBeGreaterThan(0.7)
    // most of the rotation cancelled on the way, but not all of it
    expect(r.gammaPlus / r0.gammaPlus).toBeLessThan(0.2)
    expect(r.gammaPlus / r0.gammaPlus).toBeGreaterThan(0.02)
  }, 120000)
})
