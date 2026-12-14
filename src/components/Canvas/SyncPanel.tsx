import { useState } from 'react'
import { useStore } from 'zustand'
import type { LabController } from '../../app/LabController'
import { SYNC_ID } from '../../experiments/two-arm-3d/sync'
import type { StepSeries } from '../../experiments/core/types'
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
  const series = useStore(controller.store, (s) => (s.inspected ?? s.currentTrace)?.series)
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
  const reversed = Boolean(params.reverse2)
  const symbol = CONSTANTS[constantId]?.symbol ?? 'C'
  const natural = (reversed ? -1 : 1) * ((APPROX[constantId] ?? NaN) + detune)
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
        <div className="sync-lever">
          <span>腕2の向き</span>
          <div className="sync-direction" role="group" aria-label="腕2の向き">
            {[false, true].map((rev) => (
              <button
                key={String(rev)}
                type="button"
                aria-pressed={reversed === rev}
                onClick={() => rev !== reversed && controller.switchView(SYNC_ID, { reverse2: rev })}
              >
                {rev ? '逆向き' : '同じ向き'}
              </button>
            ))}
          </div>
        </div>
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
        自然な比 {reversed ? `−(${symbol}` : symbol}
        {detune !== 0 && ` ${detune > 0 ? '+' : '−'} ${Math.abs(detune)}`}
        {reversed && ')'} ≈ {natural.toFixed(4)} · 結合 K = {K}
      </div>
      <SyncReading env={env} />
      <StrobeChart series={series} />
      <details className="muted small">
        <summary>このレバーの意味</summary>
        腕1が一周するたびに、腕2を −K·sin θ₂
        だけ一度押す（パルス結合）。どの比に揃うかは決めておらず、測っています。 整数比 {Math.round(natural)}
        /1 に揃う理論の閾値は K = 2π × {toInteger.toFixed(4)} ≈ {threshold.toFixed(4)}。K &lt; 1 は可逆、K
        &gt; 1 では周期の倍増やカオスも起こりえます。K &gt; 0 は決定的ですが BigInt の厳密計算ではありません。
        「逆向き」は腕2だけを反対に回します。トーラスは上下に映した鏡像になり（真上から見た影は同じ）、一周ごとのずれは符号が逆になります。規則は同じなので、揃い方も鏡写しです（p/q
        → −p/q）。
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

const W = 320,
  H = 128,
  PAD = { left: 30, right: 8, top: 8, bottom: 18 }
const DOT = '#6d8ff0'

/**
 * Strobe chart: the arm-2 angle each time arm 1 passes 0, lap by lap (the last laps kept by the
 * meter). Even drift draws slanted stripes; lingering near a loop draws flat stretches with
 * quick jumps; a closed loop draws q horizontal lines; chaos scatters.
 */
export function StrobeChart({ series }: { series: StepSeries | undefined }) {
  const [hover, setHover] = useState<number | null>(null)
  if (!series || series.values.length === 0) return null
  const { start, values } = series
  const n = values.length
  const plotW = W - PAD.left - PAD.right,
    plotH = H - PAD.top - PAD.bottom
  const x = (i: number) => PAD.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW)
  const y = (deg: number) => PAD.top + (1 - deg / 360) * plotH
  const r = n > 300 ? 1.2 : n > 80 ? 1.8 : 2.6
  const end = start + n - 1
  const h = hover === null ? null : Math.min(n - 1, Math.max(0, hover))
  const drift = meanDrift(values)
  return (
    <figure className="strobe-chart" data-testid="strobe-chart">
      <figcaption>一周ごとの腕2の角度（腕1が 0° を通る瞬間）</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${start}〜${end} 周目の、腕1が 0° を通る瞬間の腕2の角度（0〜360°）`}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          setHover(Math.round(((px - PAD.left) / plotW) * (n - 1)))
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 180, 360].map((d) => (
          <g key={d}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(d)} y2={y(d)} className="strobe-grid" />
            <text x={PAD.left - 4} y={y(d) + 3} textAnchor="end" className="strobe-axis">
              {d}°
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 4} className="strobe-axis">
          {start} 周
        </text>
        <text x={W - PAD.right} y={H - 4} textAnchor="end" className="strobe-axis">
          {end} 周
        </text>
        {values.map((d, i) => (
          <circle key={i} cx={x(i)} cy={y(d)} r={r} fill={DOT} />
        ))}
        {h !== null && (
          <circle cx={x(h)} cy={y(values[h]!)} r={4} fill={DOT} stroke="#0b0f17" strokeWidth={2} />
        )}
      </svg>
      {drift !== null && (
        <div className="strobe-readout mono" data-testid="strobe-drift">
          一周あたりの平均のずれ {drift > 0 ? '+' : drift < 0 ? '−' : '±'}
          {Math.abs(drift).toFixed(2)}°
        </div>
      )}
      <div className="strobe-readout mono" aria-live="polite">
        {h !== null ? `${start + h} 周目：${values[h]!.toFixed(1)}°` : '点にマウスを重ねると値が出ます'}
      </div>
      <details className="muted small">
        <summary>グラフの読み方</summary>
        斜めの縞が等間隔に並ぶ＝一定の速さでずれ続ける（結合なし）。平らな所と急な所がくり返す＝揃いかけて留まり、ときどき一気に外れる（位相スリップ）。横線が
        q 本＝q 周ごとに同じ道に戻る（揃った）。ばらばら＝カオス。直近 1,000 周まで表示します。
      </details>
    </figure>
  )
}

/**
 * Mean change of the arm-2 angle from one lap to the next, each change taken the short way
 * round (−180° … 180°). Read from the plotted laps only.
 */
export function meanDrift(values: number[]): number | null {
  if (values.length < 2) return null
  let sum = 0
  for (let i = 1; i < values.length; i++) {
    let d = values[i]! - values[i - 1]!
    if (d > 180) d -= 360
    if (d <= -180) d += 360
    sum += d
  }
  return sum / (values.length - 1)
}
