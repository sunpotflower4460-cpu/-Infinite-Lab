import { describe, expect, it } from 'vitest'
import data from '../../../src/life/data/heartbreath.json'
import { TAU, fitStrobe, parseRecord, strobe, stepWindows } from '../../../src/life/heartbreath'

describe('heart and breath on one torus', () => {
  it('gives the same fit as research/heart_torus.py on the three exported stretches', () => {
    expect(data.examples).toHaveLength(3)
    for (const ex of data.examples) {
      const f = fitStrobe(strobe({ beats: ex.beats, breaths: ex.breaths }).theta)
      expect(f.n).toBe(ex.check.n)
      expect(f.degenerate).toBe(false)
      for (const k of ['A', 'B', 'C', 'K', 'nu', 'd', 'sigma'] as const)
        expect(f[k]).toBeCloseTo(ex.check[k], 6)
      expect(f.frac).toBeCloseTo(ex.check.frac, 12)
    }
  })

  it('recovers a known pull from a noisy strobe map', () => {
    let s = 12345
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 2 - 1
    const A = TAU * 4.2,
      B = -0.4,
      C = 0.3
    const th = [0.5]
    for (let j = 0; j < 4000; j++) {
      const t = th[j]!
      th.push(t + A + B * Math.sin(t) + C * Math.cos(t) + 1.5 * rnd())
    }
    const f = fitStrobe(th)
    expect(f.B).toBeCloseTo(B, 1)
    expect(f.C).toBeCloseTo(C, 1)
    expect(f.K).toBeCloseTo(0.5, 1)
    expect(f.nu).toBeCloseTo(4.2, 2)
    expect(f.d).toBeCloseTo(TAU * 0.2, 1)
  })

  it('a heart that beats exactly four times per breath is in step everywhere; with no spread, no pull is reported', () => {
    const breaths = Array.from({ length: 60 }, (_, j) => 4 * j)
    const beats = Array.from({ length: 240 }, (_, k) => 0.3 + k)
    const f = fitStrobe(strobe({ beats, breaths }).theta)
    expect(f.frac).toBe(1)
    expect(f.d).toBeLessThan(1e-9)
    // the heart's arm sits at one place, so sin θ and cos θ cannot be told from the constant
    expect(f.degenerate).toBe(true)
    expect(f.K).toBe(0)
    expect(stepWindows([0, 1, 2, 3, 4, 5, 6]).length).toBe(1)
  })

  it('reads "kind,time" and "time,kind" lines and skips the rest', () => {
    const lines = ['種類,時刻', ...Array.from({ length: 30 }, (_, k) => `beat,${10 + k * 0.9}`)]
    for (let j = 0; j < 10; j++) lines.push(`${10 + j * 3.5},呼吸`)
    const r = parseRecord(lines.join('\n'))
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.rec.beats).toHaveLength(30)
      expect(r.rec.breaths).toHaveLength(10)
      expect(r.rec.beats[0]).toBe(0)
    }
    const bad = parseRecord('beat,1\nbreath,2')
    expect(bad.ok).toBe(false)
  })
})
