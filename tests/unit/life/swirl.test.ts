import { describe, expect, it } from 'vitest'
import {
  cutCores,
  newSwirl,
  readSwirl,
  stepSwirl,
  vortexLine,
  type SwirlOptions,
} from '../../../src/life/swirl'

// a coarse grid keeps these fast; the room runs 96 × 256
const coarse = (o: SwirlOptions) => newSwirl({ nr: 48, nz: 128, ...o })
const runTo = (s: ReturnType<typeof newSwirl>, T: number) => {
  while (s.t < T - 1e-9) stepSwirl(s)
  return s
}

describe('swirling vortex rings', () => {
  it('without swirl the vortex lines are circles round the axis and there is no helicity', () => {
    const s = coarse({ pairing: 'single', swirl: 0 })
    const r = readSwirl(s)
    expect(Math.abs(r.helicity[2])).toBeLessThan(1e-12)
    expect(vortexLine(s, r.rings[0]!, 0.1).twist).toBe(Infinity)
  })

  it('with swirl a vortex line winds round the core: a helix on a torus, its sign the sign of the helicity', () => {
    for (const swirl of [1, 2]) {
      const s = coarse({ pairing: 'single', swirl })
      const r = readSwirl(s)
      const tw = vortexLine(s, r.rings[0]!, 0.1).twist
      expect(r.helicity[2]).toBeGreaterThan(0)
      expect(tw).toBeGreaterThan(0)
      expect(Number.isFinite(tw)).toBe(true)
    }
    // twice the swirl, twice the turns round the core per turn round the axis
    const tw1 = vortexLine(coarse({ pairing: 'single', swirl: 1 }), { r: 1, z: 0 }, 0.1).twist
    const tw2 = vortexLine(coarse({ pairing: 'single', swirl: 2 }), { r: 1, z: 0 }, 0.1).twist
    expect(tw1 / tw2).toBeCloseTo(2, 1)
  })

  it('the mirror pair has opposite handedness (helicity cancels); the counter-swirling pair the same', () => {
    for (const pairing of ['mirror', 'counter'] as const) {
      const s = runTo(coarse({ pairing, swirl: 1.5 }), 3)
      const r = readSwirl(s)
      const [a, b] = r.rings
      const twA = vortexLine(s, a!, 0.1).twist,
        twB = vortexLine(s, b!, 0.1).twist
      if (pairing === 'mirror') {
        expect(r.helicity[0]).toBeCloseTo(-r.helicity[1], 9)
        expect(Math.sign(twA)).toBe(-Math.sign(twB))
      } else {
        expect(r.helicity[0]).toBeCloseTo(r.helicity[1], 9)
        expect(Math.sign(twA)).toBe(Math.sign(twB))
      }
      expect(Math.sign(twA)).toBe(Math.sign(r.helicity[0]))
    }
  })

  it('swirl enters the motion only through C², so the two pairings move alike', () => {
    const m = readSwirl(runTo(coarse({ pairing: 'mirror', swirl: 1.5 }), 3)).rings[0]!
    const c = readSwirl(runTo(coarse({ pairing: 'counter', swirl: 1.5 }), 3)).rings[0]!
    expect(Math.abs(m.r - c.r)).toBeLessThan(1e-3)
    expect(Math.abs(m.z - c.z)).toBeLessThan(1e-3)
  })

  it('facing each other the rings slow down and spread; angular momentum is kept', () => {
    const s = newSwirl({ pairing: 'mirror', swirl: 1.5 }) // the room's grid
    const L0 = readSwirl(s).angular
    runTo(s, 8)
    const r = readSwirl(s)
    expect(r.rings[0]!.r).toBeGreaterThan(1.3)
    expect(Math.abs(r.rings[0]!.z)).toBeLessThan(1.5 / 2)
    expect(Math.abs(r.angular / L0 - 1)).toBeLessThan(0.03)
  })

  it('a single ring with swirl travels more slowly than one without', () => {
    const plain = readSwirl(runTo(coarse({ pairing: 'single', swirl: 0 }), 4)).rings[0]!.z
    const swirling = readSwirl(runTo(coarse({ pairing: 'single', swirl: 2 }), 4)).rings[0]!.z
    expect(plain).toBeGreaterThan(0.5)
    expect(swirling).toBeLessThan(plain)
  })

  it('in the cut through the axis each ring shows twice, turning and crossing opposite ways on the two sides', () => {
    for (const pairing of ['single', 'mirror', 'counter'] as const) {
      const s = runTo(coarse({ pairing, swirl: 1.5 }), 2)
      const r = readSwirl(s)
      const cores = cutCores(s, r)
      expect(cores).toHaveLength(2 * r.rings.length)
      r.rings.forEach((ring, k) => {
        const [left, right] = [cores[2 * k]!, cores[2 * k + 1]!]
        expect(left.x).toBeCloseTo(-right.x, 12)
        expect(left.spin).toBe(-right.spin)
        expect(left.across).toBe(-right.across)
        // turning and crossing together give the handedness: the sign of that ring's helicity
        const h = pairing === 'single' ? r.helicity[2] : r.helicity[ring.z < 0 ? 0 : 1]
        for (const c of [left, right]) expect(c.spin * c.across).toBe(Math.sign(h))
      })
    }
    const plain = coarse({ pairing: 'single', swirl: 0 })
    expect(cutCores(plain, readSwirl(plain)).map((c) => c.across)).toEqual([0, 0])
  })
})
