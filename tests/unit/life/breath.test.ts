import { describe, expect, it } from 'vitest'
import { impulse } from '../../../src/life/rings'
import { breathDt, newBreath, newBreathRecord, rmsRadius, stepBreath } from '../../../src/life/breath'

const run = (gap: number, until: (t: number, passes: number) => boolean, dt = breathDt(gap)) => {
  const s = newBreath(gap, dt)
  const rec = newBreathRecord(s, gap)
  while (!until(s.t, rec.passes.length)) stepBreath(s, rec)
  return { s, rec }
}

describe('a breathing pair of rings', () => {
  it('at spacing 1, one ring grows while the other shrinks, and the mean of R² stays put', () => {
    const { s, rec } = run(1, (t) => t >= 30)
    expect(rec.passes.length).toBe(4)
    const at = rec.samples.find((x) => x.t >= rec.passes[0]! - 0.05)!
    expect(Math.min(...at.r)).toBeLessThan(0.65)
    expect(Math.max(...at.r)).toBeGreaterThan(1.25)
    // the exact invariant is Σ Γ r² over the core elements; the core centres alone shift by the
    // change in core size (a few 0.1 %)
    for (const x of rec.samples) expect(Math.abs(rmsRadius(x.r) - 1)).toBeLessThan(0.004)
    expect(Math.abs(impulse(s) / rec.p0 - 1)).toBeLessThan(1e-3)
    // the passes come at an even beat
    const gaps = rec.passes.slice(1).map((p, i) => p - rec.passes[i]!)
    for (const g of gaps) expect(g).toBeCloseTo(7.3, 0)
  })

  it('the shrunk ring has a fatter core and the grown one a thinner core, each keeping a²R', () => {
    const { rec } = run(1, (_t, n) => n >= 1)
    const x = rec.atPass!
    const small = x.r[0] < x.r[1] ? 0 : 1,
      big = 1 - small
    expect(x.a[small]).toBeGreaterThan(rec.a0 * 1.2)
    expect(x.a[big]).toBeLessThan(rec.a0 * 0.92)
    for (const k of [0, 1]) expect(Math.abs((x.a[k]! ** 2 * x.r[k]!) / rec.a0 ** 2 - 1)).toBeLessThan(0.05)
    // the hole never comes near closing
    expect(rec.holeMin).toBeGreaterThan(5)
  })

  it('the wider the spacing, the longer the first half-breath and the more it gathers at its end', () => {
    const out = [1, 2, 3].map((g) => run(g, (_t, n) => n >= 1).rec)
    const T = out.map((r) => r.passes[0]!)
    expect(T[0]).toBeCloseTo(3.66, 1)
    expect(T[1]).toBeCloseTo(13.57, 1)
    expect(T[2]).toBeCloseTo(32.2, 0)
    const h = out.map((r) => r.half!)
    expect(h[0]).toBeGreaterThan(0.45)
    expect(h[0]).toBeLessThan(0.5)
    expect(h[1]).toBeGreaterThan(0.63)
    expect(h[2]).toBeGreaterThan(0.77)
  })

  it('at spacing 1 the passes and the core sizes do not depend on the time step', () => {
    const a = run(1, (t) => t >= 30, 0.01).rec
    const b = run(1, (t) => t >= 30, 0.0025).rec
    expect(a.passes.length).toBe(b.passes.length)
    a.passes.forEach((p, i) => expect(Math.abs(p - b.passes[i]!)).toBeLessThan(0.1))
    const la = a.samples[a.samples.length - 1]!,
      lb = b.samples[b.samples.length - 1]!
    for (const k of [0, 1]) expect(Math.abs(la.a[k]! - lb.a[k]!)).toBeLessThan(0.01)
  })

  it('the first passage at spacing 2 does not depend on the time step', () => {
    const a = run(2, (_t, n) => n >= 1, 0.01).rec.passes[0]!
    const b = run(2, (_t, n) => n >= 1, 0.005).rec.passes[0]!
    expect(Math.abs(a - b)).toBeLessThan(0.05)
  })
})
