import { useState } from 'react'
import { useStore } from 'zustand'
import type { LabController } from '../../app/LabController'
import { SYNC_ID } from '../../experiments/two-arm-3d/sync'
import { PRESETS } from '../../lab/presets'
import { CONSTANTS } from '../../math/constants'

const TEMPLATES = PRESETS.filter((p) => p.config.experiment === SYNC_ID)

/** Approximate value of each selectable constant (for the theory line only). */
const APPROX: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  sqrt2: Math.SQRT2,
  phi: (1 + Math.sqrt(5)) / 2,
  'frac-22-7': 22 / 7,
  'frac-355-113': 355 / 113,
  'dec-3-14': 3.14,
}

/**
 * Levers (coupling K, natural-ratio shift Δ), templates, and what was measured for the Sync
 * torus. A lever recomputes up to the same step on release; the rule names no target ratio,
 * so the readout only reports what the run did.
 */
export function SyncPanel({ controller, disabled }: { controller: LabController; disabled: boolean }) {
  const params = useStore(controller.store, (s) => s.params)
  const constantId = useStore(controller.store, (s) => s.constantId)
  const env = useStore(controller.store, (s) => (s.inspected ?? s.currentTrace)?.env)
  const K = Number(params.K)
  const detune = Number(params.detune)
  const [draftK, setDraftK] = useState<number | null>(null)
  const [draftD, setDraftD] = useState<number | null>(null)
  const commit = (key: 'K' | 'detune', value: number | null) => {
    if (value === null) return
    if (key === 'K') setDraftK(null)
    else setDraftD(null)
    if (value !== Number(params[key])) controller.switchView(SYNC_ID, { [key]: value })
  }
  const symbol = CONSTANTS[constantId]?.symbol ?? 'C'
  const natural = (APPROX[constantId] ?? NaN) + detune
  const toInteger = Math.abs(natural - Math.round(natural))
  const threshold = 2 * Math.PI * toInteger

  return (
    <div className="observation-rule sync-panel" data-testid="sync-panel">
      <fieldset disabled={disabled}>
        <label className="sync-lever">
          <span>結合 K（揃える力）</span>
          <input
            aria-label="結合 K"
            type="range"
            min="0"
            max="2"
            step="0.01"
            value={draftK ?? K}
            onChange={(e) => setDraftK(Number(e.target.value))}
            onPointerUp={() => commit('K', draftK)}
            onKeyUp={() => commit('K', draftK)}
            onBlur={() => commit('K', draftK)}
          />{' '}
          <span className="mono">{(draftK ?? K).toFixed(2)}</span>
        </label>
        <label className="sync-lever">
          <span>自然な比のずらし Δ</span>
          <input
            aria-label="自然な比のずらし Δ"
            type="range"
            min="-1"
            max="1"
            step="0.01"
            value={draftD ?? detune}
            onChange={(e) => setDraftD(Number(e.target.value))}
            onPointerUp={() => commit('detune', draftD)}
            onKeyUp={() => commit('detune', draftD)}
            onBlur={() => commit('detune', draftD)}
          />{' '}
          <span className="mono">{(draftD ?? detune).toFixed(2)}</span>
        </label>
        <label>
          <span>テンプレ</span>
          <select
            aria-label="Sync テンプレ"
            value=""
            onChange={(e) => e.target.value && controller.applyPreset(e.target.value)}
          >
            <option value="">選ぶ…</option>
            {TEMPLATES.map((t) => (
              <option key={t.id} value={t.id} title={t.description}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <div>
        自然な比 {symbol}
        {detune !== 0 && ` ${detune > 0 ? '+' : '−'} ${Math.abs(detune)}`} ≈ {natural.toFixed(4)} · 結合 K ={' '}
        {K}
      </div>
      <SyncReading env={env} />
      <details className="muted small">
        <summary>このレバーの意味</summary>
        腕1が一周するたびに、腕2を −K·sin θ₂
        だけ一度押す（パルス結合）。どの比に揃うかは決めておらず、測っています。 整数比 {Math.round(natural)}
        /1 に揃う理論の閾値は K = 2π × {toInteger.toFixed(4)} ≈ {threshold.toFixed(4)}。K &lt; 1 は可逆、K
        &gt; 1 では周期の倍増やカオスも起こりえます。K &gt; 0 は決定的ですが BigInt の厳密計算ではありません。
      </details>
    </div>
  )
}

function SyncReading({ env }: { env: Record<string, number> | undefined }) {
  if (!env || env.sync_laps === undefined)
    return <div data-testid="sync-reading">測定：まだ計算していません</div>
  const laps = env.sync_laps
  if (laps === 0) return <div data-testid="sync-reading">測定：腕1がまだ一周していません</div>
  const q = env.sync_q!
  const near = env.sync_nearest_q!
  const mismatch = env.sync_mismatch!
  return (
    <div data-testid="sync-reading">
      <div>
        測った比 <span className="mono">{env.sync_ratio!.toFixed(5)}</span>
        {q > 0 && ` = ${env.sync_p}/${q}`}（{laps.toLocaleString()} 周）
      </div>
      {q > 0 ? (
        <div className="sync-locked">
          揃った：{q} 周ごとに同じ道に戻る（{env.sync_since! + 1} 周目から）
        </div>
      ) : (
        <div>
          揃っていない
          {near > 0 &&
            mismatch >= 0 &&
            `：いちばん近いのは ${near} 周ごとの戻りで、毎回 ${((mismatch * 180) / Math.PI).toFixed(2)}° ずれる`}
        </div>
      )}
    </div>
  )
}
