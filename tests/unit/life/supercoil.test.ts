import { describe, expect, it } from 'vitest'
import { linkingNumber } from '../../../src/life/dna'
import {
  CONTACT_NM,
  duplexStrands,
  energyOf,
  minGapNm,
  newCoil,
  relax,
  writhe,
  ZAJAC,
} from '../../../src/life/supercoil'

const maxAbsZ = (x: Float64Array) => {
  let m = 0
  for (let i = 2; i < x.length; i += 3) m = Math.max(m, Math.abs(x[i]!))
  return m
}

describe('writhe of a closed polygon', () => {
  it('is 0 for a planar ring and changes sign in a mirror', () => {
    const flat = newCoil({ bp: 630, deltaLk: 0, wobble: 0 })
    expect(writhe(flat.x, flat.N)).toBeCloseTo(0, 12)
    const s = relax(newCoil({ bp: 630, deltaLk: 2 }), 1500)
    const mirror = Float64Array.from(s.x, (v, i) => (i % 3 === 2 ? -v : v))
    expect(writhe(mirror, s.N)).toBeCloseTo(-s.writhe, 10)
  })
})

describe('supercoiling grows from elasticity (630 bp, 60 turns)', () => {
  it(`below Zajac's threshold √3·Lp/Lt ≈ ${ZAJAC.toFixed(3)} the circle stays: ΔLk = 1`, () => {
    const s = newCoil({ bp: 630, deltaLk: 1 })
    const z0 = maxAbsZ(s.x)
    relax(s, 3000)
    expect(Math.abs(s.writhe)).toBeLessThan(0.01)
    expect(maxAbsZ(s.x)).toBeLessThan(z0)
  }, 60_000)

  for (const dLk of [1.6, -1.6])
    it(`above the threshold the ring buckles and writhes with the sign of ΔLk: ΔLk = ${dLk}`, () => {
      const s = newCoil({ bp: 630, deltaLk: dLk })
      const e0 = s.energy
      relax(s, 3000)
      expect(Math.sign(s.writhe)).toBe(Math.sign(dLk))
      expect(Math.abs(s.writhe)).toBeGreaterThan(0.8)
      expect(s.energy).toBeLessThan(e0)
    }, 60_000)

  it('at σ ≈ −0.067 most of the missing turns go into writhe', () => {
    const s = relax(newCoil({ bp: 630, deltaLk: -4 }), 3000)
    const ratio = s.writhe / -4
    expect(ratio).toBeGreaterThan(0.6)
    expect(ratio).toBeLessThan(0.9)
    const e = energyOf(s)
    expect(e.bending).toBeGreaterThan(e.twist) // the energy moved from twist into bending
  }, 60_000)
})

describe('topology', () => {
  it('the duplex never passes through itself while relaxing (σ = −0.1, the most crowded case)', () => {
    const s = newCoil({ bp: 630, deltaLk: -6 })
    let closest = Infinity
    for (let k = 0; k < 300; k++) {
      relax(s, 10)
      closest = Math.min(closest, minGapNm(s))
    }
    expect(closest).toBeGreaterThan(0.8 * CONTACT_NM) // contact only ever dents, never pierces
    expect(s.rejected).toBe(0) // the Wr-jump guard was never needed
  }, 60_000)
})

describe('the drawn strands', () => {
  for (const dLk of [0, -4, -6, 3])
    it(`link exactly Lk = 60 + ΔLk times around the coiled axis (White: Lk = Tw + Wr), ΔLk = ${dLk}`, () => {
      const s = relax(newCoil({ bp: 630, deltaLk: dLk }), 2000)
      const lk = 60 + dLk
      const { strands } = duplexStrands(s, lk, 1)
      expect(linkingNumber(strands[0], strands[1])).toBeCloseTo(lk, 2)
    }, 120_000)
})
