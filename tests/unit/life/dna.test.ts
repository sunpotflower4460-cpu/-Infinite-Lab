import { describe, expect, it } from 'vitest'
import { dnaGeometry, dnaRing, HELICAL_REPEAT, linkingNumber } from '../../../src/life/dna'

describe('circular DNA, stage 1', () => {
  it('210 bp is exactly 20 turns: closes with no twist energy', () => {
    const r = dnaRing(210)
    expect(r.tw0).toBe(20)
    expect([r.lk, r.deltaLk, r.twistEnergyKT, r.seamGapDeg]).toEqual([20, 0, 0, 0])
  })

  it('215 bp wants 20.48 turns: relaxed it misses the seam by ≈ 171°, closed it stores twist energy', () => {
    const r = dnaRing(215)
    expect(r.tw0).toBeCloseTo(215 / HELICAL_REPEAT, 12)
    expect(r.lk).toBe(20)
    expect(r.seamGapDeg).toBeCloseTo(0.47619 * 360, 3)
    // (2π² · 75 nm / 73.1 nm) · 0.4762² ≈ 4.59 kT
    expect(r.twistEnergyKT).toBeCloseTo(((2 * Math.PI ** 2 * 75) / (215 * 0.34)) * (20 - 215 / 10.5) ** 2, 9)
    expect(r.sigma).toBeCloseTo(-0.4762 / 20.476, 3)
  })

  for (const bp of [105, 210, 215, 336])
    it(`${bp} bp closed: the two strands link Lk times (Gauss integral), right-handed`, () => {
      const g = dnaGeometry(bp, 'closed', 1, 48)
      const lk = linkingNumber(g.strands[0], g.strands[1])
      expect(lk).toBeCloseTo(dnaRing(bp).lk, 6)
    })

  it('relaxed strands do not close unless Tw₀ is an integer', () => {
    const g = dnaGeometry(215, 'relaxed')
    const s = g.strands[0]
    const end = s.length - 3
    expect(Math.hypot(s[0]! - s[end]!, s[1]! - s[end + 1]!, s[2]! - s[end + 2]!)).toBeGreaterThan(1)
    const c = dnaGeometry(210, 'relaxed').strands[0]
    const e2 = c.length - 3
    expect(Math.hypot(c[0]! - c[e2]!, c[1]! - c[e2 + 1]!, c[2]! - c[e2 + 2]!)).toBeLessThan(1e-4)
  })
})
