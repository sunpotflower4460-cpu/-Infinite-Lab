import { describe, expect, it } from 'vitest'
import type { GeometryBatchWriter } from '../../../src/geometry/batch'
import type { GeometryInstruction } from '../../../src/geometry/types'
import { PRESETS } from '../../../src/lab/presets'
import { circularDistance, MAX_Q, type SyncMeterState } from '../../../src/experiments/two-arm-3d/sync'
import { makeRunner } from '../helpers'

const SYNC = 'two-arm-torus-sync'

/** Run `steps` steps and return the last step's values (rule + measurements). */
function finalEnv(constant: string, params: Record<string, number>, steps = 100_000) {
  const r = makeRunner(SYNC, 100_000, params, 'integer', constant)
  r.advance(steps, undefined, true)
  return r.lastTrace!.env
}

function points(id: string, constant: string, params: Record<string, number>, steps: number) {
  const r = makeRunner(id, 100_000, params, 'integer', constant)
  const out: GeometryInstruction[] = []
  r.advance(steps, {
    push: (_n: number, g: GeometryInstruction) => out.push(g),
  } as unknown as GeometryBatchWriter)
  return out
}

describe('Sync torus with K = 0 is the Torus', () => {
  for (const constant of ['pi', 'frac-22-7', 'phi'])
    it(`${constant}: identical coordinates for 20,000 steps`, () => {
      const torus = points('two-arm-torus', constant, { dt: 0.05, r1: 1.3, r2: 1 }, 20_000)
      const sync = points(SYNC, constant, { dt: 0.05, r1: 1.3, r2: 1, K: 0 }, 20_000)
      expect(sync).toEqual(torus)
    })
})

describe('sampled once per lap, the rule is the sine circle map', () => {
  it('matches an independent iteration of θ ← θ + 2π(C + Δ) − K sin θ', () => {
    const K = 0.5,
      detune = 0.2,
      dt = 0.05
    const r = makeRunner(SYNC, 100_000, { K, detune, dt }, 'integer', 'pi')
    const psis: number[] = []
    while (psis.length < 60) {
      r.advance(1, undefined, true)
      const env = r.lastTrace!.env
      if (env.lap === 1) psis.push(env.psi!)
      else expect(env.lap).toBe(0)
    }
    // independent: arm 2 starts at 0 and turns 2π(π + Δ) per lap, nudged at the end of each lap
    let theta = 0
    for (let k = 0; k < psis.length; k++) {
      theta = theta + 2 * Math.PI * (Math.PI + detune)
      expect(circularDistance(theta, psis[k]!)).toBeLessThan(1e-8)
      theta -= K * Math.sin(theta)
    }
  })
})

describe('locking matches the theory of the sine circle map', () => {
  it('π locks onto 3/1 exactly when K passes 2π(π − 3) ≈ 0.8896', () => {
    const threshold = 2 * Math.PI * (Math.PI - 3)
    const below = finalEnv('pi', { K: threshold - 0.005 })
    const above = finalEnv('pi', { K: threshold + 0.005 })
    expect(below.sync_q).toBe(0)
    expect(Math.abs(below.sync_ratio! - 3)).toBeGreaterThan(0.01)
    expect([above.sync_q, above.sync_p]).toEqual([1, 3])
  })

  it('without coupling, π never returns; its nearest return is every 7 laps, off by 2π·|7π − 22|', () => {
    const env = finalEnv('pi', { K: 0 }, 20_000)
    expect(env.sync_q).toBe(0)
    expect(env.sync_ratio).toBe(Math.PI)
    expect(env.sync_nearest_q).toBe(7)
    expect(env.sync_mismatch!).toBeCloseTo(2 * Math.PI * Math.abs(7 * Math.PI - 22), 9)
  })

  it('without coupling, 22/7 returns every 7 laps from the start', () => {
    const env = finalEnv('frac-22-7', { K: 0 }, 20_000)
    expect([env.sync_q, env.sync_p, env.sync_since]).toEqual([7, 22, 0])
  })

  it('different start angles settle on the same closed loop', () => {
    /** Arm-2 angles at the last q lap-samples, sorted: the closed loop's crossings of θ₁ = 0. */
    const crossings = (phase2: number) => {
      const r = makeRunner(SYNC, 100_000, { K: 0.7, detune: 0.36, phase2 }, 'integer', 'pi')
      r.advance(100_000, undefined, true)
      const env = r.lastTrace!.env
      expect([env.sync_q, env.sync_p]).toEqual([2, 7])
      const m = (r.snapshot() as { meter: SyncMeterState }).meter
      return [1, 2].map((k) => m.ring[(m.laps - k) % MAX_Q]!).sort((a, b) => a - b)
    }
    const a = crossings(0)
    for (const phase2 of [90, 180, 300]) {
      const b = crossings(phase2)
      for (let i = 0; i < 2; i++) expect(circularDistance(a[i]!, b[i]!)).toBeLessThan(1e-9)
    }
  })
})

describe('replay', () => {
  it('re-executing a step from a checkpoint gives the same values', () => {
    const r = makeRunner(SYNC, 100_000, { K: 0.95, detune: 0.45 }, 'integer', 'pi')
    r.advance(5_437, undefined, true)
    const last = r.lastTrace!.env
    const again = r.inspect(5_437).env
    expect(again).toEqual(last)
  })
})

describe('every Sync template does what its description says', () => {
  const expected: Record<string, { q: number; p?: number }> = {
    'sync-free': { q: 0 },
    'sync-22-7': { q: 7, p: 22 },
    'sync-pi-below': { q: 0 },
    'sync-pi-3': { q: 1, p: 3 },
    'sync-7-2': { q: 2, p: 7 },
    'sync-7-2-start': { q: 2, p: 7 },
    'sync-18-5': { q: 5, p: 18 },
    'sync-golden': { q: 0 },
    'sync-doubling': { q: 16, p: 56 },
    'sync-chaos': { q: 0 },
  }
  const templates = PRESETS.filter((p) => p.config.experiment === SYNC)
  it('lists ten templates', () =>
    expect(templates.map((t) => t.id).sort()).toEqual(Object.keys(expected).sort()))
  for (const t of templates)
    it(`${t.id}: ${t.name}`, () => {
      const env = finalEnv(t.config.constant, t.config.parameters as Record<string, number>)
      const want = expected[t.id]!
      expect(env.sync_q).toBe(want.q)
      if (want.p !== undefined) expect(env.sync_p).toBe(want.p)
    }, 30_000)
})
