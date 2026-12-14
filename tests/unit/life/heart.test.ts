import { describe, expect, it } from 'vitest'
import {
  ellipticKE,
  newHeart,
  newObserver,
  observe,
  readRing,
  ringPsi,
  ringVelocity,
  stepHeart,
  strokeRatio,
  type HeartOptions,
} from '../../../src/life/heart'

function runTo(t: number, opts: HeartOptions = {}) {
  const s = newHeart(opts)
  const ob = newObserver(s)
  while (s.t < t - 1e-9) {
    stepHeart(s)
    observe(s, ob)
  }
  return { s, ob, ring: readRing(s, ob)! }
}

describe('the ring kernel', () => {
  it('complete elliptic integrals', () => {
    expect(ellipticKE(0)).toEqual([Math.PI / 2, Math.PI / 2])
    const [K, E] = ellipticKE(0.5)
    expect(K).toBeCloseTo(1.8540746773, 9)
    expect(E).toBeCloseTo(1.350643881, 9)
  })

  it('velocity is the curl of the stream function (divergence-free), exact on the axis', () => {
    for (const [r, z] of [
      [0.3, 0.4],
      [1.1, -0.2],
      [2, 1.5],
      [0.02, 0.3],
    ] as const) {
      const o: [number, number] = [0, 0]
      ringVelocity(r, z, 1, 0, 1, 0.1, o)
      const h = 1e-6
      const uz = (ringPsi(r + h, z, 1, 0, 1, 0.1) - ringPsi(r - h, z, 1, 0, 1, 0.1)) / (2 * h) / r
      const ur = -(ringPsi(r, z + h, 1, 0, 1, 0.1) - ringPsi(r, z - h, 1, 0, 1, 0.1)) / (2 * h) / r
      expect(o[0]).toBeCloseTo(ur, 6)
      expect(o[1]).toBeCloseTo(uz, 6)
    }
    const o: [number, number] = [0, 0]
    ringVelocity(0, 0.5, 1, 0, 1, 0, o) // Γa²/(2(a² + x²)^{3/2})
    expect(o[1]).toBeCloseTo(1 / (2 * 1.25 ** 1.5), 12)
  })
})

describe('the mitral jet (D 2.5 cm, 70 cm/s, 180 ms)', () => {
  it('sheds Γ = ∫½U² dt = U²T/4 over a stroke of L = 2UT/π', () => {
    const { s } = runTo(0.2, { tracerDensity: 0.3 })
    expect(s.shed).toBeCloseTo((70 * 70 * 0.18) / 4, 0)
    expect(s.stroke / s.o.diameterCm).toBeCloseTo(strokeRatio(s.o), 2)
  })

  it('rolls up into a ring that moves at Kelvin’s speed and carries blood round its core', () => {
    const { s, ring } = runTo(0.3)
    expect(ring.rc / s.R0).toBeGreaterThan(1.2) // the ring is wider than the orifice
    expect(ring.rc / s.R0).toBeLessThan(1.6)
    expect(ring.ringGamma / s.shed).toBeGreaterThan(0.9)
    expect(Math.abs(ring.speed / ring.kelvin - 1)).toBeLessThan(0.25)
    expect(ring.speed).toBeGreaterThan(0.2 * 70) // slower than the jet: about a third of it
    expect(ring.speed).toBeLessThan(0.5 * 70)
    expect(ring.looped).toBeGreaterThanOrEqual(5)
    expect(ring.maxTurns).toBeGreaterThan(2)
  }, 60_000)

  it('a longer E-wave (L/D ≈ 5.7) leaves part of the circulation outside the ring', () => {
    const short = runTo(0.3, { tracerDensity: 0.3 })
    const long = runTo(0.44, { durationS: 0.32, tracerDensity: 0.3 })
    expect(long.ring.ringGamma / long.s.shed).toBeLessThan(0.92)
    expect(long.ring.ringGamma / long.s.shed).toBeLessThan(short.ring.ringGamma / short.s.shed - 0.05)
  }, 60_000)

  it('does not depend on the time step (1 ms vs 0.5 ms)', () => {
    const a = runTo(0.3, { tracerDensity: 0.3 }).ring
    const b = runTo(0.3, { dt: 0.0005, tracerDensity: 0.3 }).ring
    expect(Math.abs(b.rc / a.rc - 1)).toBeLessThan(0.02)
    expect(Math.abs(b.zc / a.zc - 1)).toBeLessThan(0.03)
  }, 60_000)
})
