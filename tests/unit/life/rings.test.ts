import { describe, expect, it } from 'vitest'
import {
  cores,
  impulse,
  newRings,
  newRingsObserver,
  observeRings,
  RING_DEFAULTS,
  stepRings,
  type RingsMode,
} from '../../../src/life/rings'

function run(mode: RingsMode) {
  const s = newRings({ mode })
  const ob = newRingsObserver(s)
  const p0 = impulse(s)
  let symmetric = true
  while (s.t < RING_DEFAULTS[mode].end - 1e-9) {
    stepRings(s)
    observeRings(s, ob)
    const [a, b] = cores(s)
    if (mode === 'head-on' && (a.r !== b.r || a.z !== -b.z)) symmetric = false
  }
  return { s, ob, p0, symmetric }
}

describe('two vortex rings', () => {
  it('turning opposite ways and facing each other, they stop short and spread into a larger circle', () => {
    const { s, ob, symmetric } = run('head-on')
    const [a, b] = cores(s)
    expect(symmetric).toBe(true)
    expect(ob.passes).toHaveLength(0)
    expect(Math.hypot(a.r - b.r, a.z - b.z)).toBeLessThan(0.2) // pressed together …
    expect(a.r).toBeGreaterThan(4) // … on a circle 4–5 times as wide
  }, 60_000)

  it('turning the same way, they pass through each other again and again (leapfrog)', () => {
    const { s, ob, p0 } = run('leapfrog')
    expect(ob.passes.length).toBe(4)
    const gaps = ob.passes.slice(1).map((t, i) => t - ob.passes[i]!)
    for (const g of gaps) expect(g).toBeCloseTo(7.3, 0)
    // in the cut the two cores circle each other once per two passes
    expect(Math.abs(ob.orbit) / (2 * Math.PI)).toBeGreaterThan(1.8)
    expect(Math.abs(ob.orbit) / (2 * Math.PI)).toBeLessThan(2.2)
    // the impulse π Σ Γ r² is a constant of the motion
    expect(Math.abs(impulse(s) / p0 - 1)).toBeLessThan(1e-3)
  }, 60_000)
})
