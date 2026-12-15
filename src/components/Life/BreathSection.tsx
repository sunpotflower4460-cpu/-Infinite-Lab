import { useEffect, useState } from 'react'
import {
  BREATH_GAPS,
  newBreath,
  newBreathRecord,
  rmsRadius,
  stepBreath,
  type BreathRecord,
  type BreathSample,
} from '../../life/breath'
import { impulse, type RingsState } from '../../life/rings'
import { More, Section } from '../Golden/Sections'
import { Canvas } from './YinYangSection'

const COLOR = ['#e6be79', '#6d8ff0'] as const
const FRAME_BUDGET_MS = 28
const DRAW_EVERY_MS = 80

interface Run {
  s: RingsState
  rec: BreathRecord
}
const newRun = (gap: number): Run => {
  const s = newBreath(gap)
  return { s, rec: newBreathRecord(s, gap) }
}
const finished = (run: Run) => run.s.t >= run.rec.end - 1e-9

export function BreathSection() {
  const [gap, setGap] = useState(1)
  const [run, setRun] = useState<Run>(() => newRun(1))
  const [paused, setPaused] = useState(false)
  const [frame, setFrame] = useState(0)
  const [shapes, setShapes] = useState<Record<number, { half: number; T: number }>>({})
  const restart = (g: number) => {
    setGap(g)
    setPaused(false)
    setRun(newRun(g))
  }

  useEffect(() => {
    if (paused) return
    let raf = 0
    let drawn = 0
    const tick = () => {
      const t0 = performance.now()
      while (!finished(run) && performance.now() - t0 < FRAME_BUDGET_MS) stepBreath(run.s, run.rec)
      if (finished(run) || t0 - drawn > DRAW_EVERY_MS) {
        drawn = t0
        const { half, passes, gap: g } = run.rec
        if (half !== null) setShapes((m) => (m[g] ? m : { ...m, [g]: { half, T: passes[0]! } }))
        setFrame((f) => f + 1)
      }
      if (!finished(run)) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [run, paused])

  const { s, rec } = run
  const done = finished(run)
  const last = rec.samples[rec.samples.length - 1]!
  const big = last.r[0] > last.r[1] ? 0 : 1

  return (
    <Section
      id="breath"
      n={10}
      title="呼吸するトーラス（二つの渦の輪が交互にふくらむ）"
      gist={
        <>
          渦の輪は<b>一つだけだと呼吸しません</b>
          （輪の勢い πΓR² が保存されるので、同じ大きさのまま進むだけ）。同じ向きの輪がもう一つあると、
          <b>一方がふくらむと、もう一方が縮み</b>
          、くぐり抜けて入れ替わりながら、交互に呼吸します。二つの半径の二乗平均は変わりません。間隔が広い（つながりがゆるい）ほど、息は長くなり、
          <b>静かな時間のあとに一気に入れ替わる</b>形になります。
        </>
      }
      look={[
        <>
          <b>斜めから</b>
          ：線の太さは芯の本当の太さ。縮んだ輪は芯が太く、ふくらんだ輪は芯が細くなります（芯の体積 a²R
          が保たれるので）。
        </>,
        <>
          <b>断面</b>
          ：軸を通る切り口。二つの芯が互いのまわりを回ります。立体で見た「吸う・吐く」は、断面で見ると「回り合う」です。
        </>,
        <>
          <b>半径のグラフ</b>：金と青が交互に上下し、点線（二つの半径の二乗平均）は 1
          のまま。下の刻みがくぐり抜け。
        </>,
        <>
          <b>息の形</b>：間隔のボタンを押すと、このページで測った点が増えます。0.5 なら均等に変わる息、1
          に近いほど「ずっと静かで、最後に一気に」の息です。
        </>,
      ]}
      figure={
        <div>
          <div className="yy-dots">
            <figure>
              <Canvas
                w={300}
                h={240}
                draw={(c) => drawOblique(c, s, last, gap)}
                deps={[frame, run]}
                testid="breath-oblique"
                label="斜めから見た二つの渦の輪。線の太さは芯の太さ"
              />
              <figcaption>
                {gap > 2 ? '斜めから（間隔 3 以上は芯の太さを描かない）' : '斜めから（線の太さ＝芯の太さ）'}
              </figcaption>
            </figure>
            <figure>
              <Canvas
                w={300}
                h={240}
                draw={(c) => drawCut(c, s, rec, gap)}
                deps={[frame, run]}
                testid="breath-cut"
                label="軸を通る断面。二つの芯が互いのまわりを回る"
              />
              <figcaption>断面（細い線は芯の通った道）</figcaption>
            </figure>
          </div>
          <div className="yy-beat">
            <RadiusPlot rec={rec} />
            <ShapePlot shapes={shapes} />
          </div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="二つの輪の間隔">
              {BREATH_GAPS.map((g) => (
                <button key={g} aria-pressed={gap === g} onClick={() => restart(g)}>
                  間隔 {g}
                </button>
              ))}
            </div>
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => restart(gap)}>はじめから</button>
            </div>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="breath-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="breath-status">
              {s.t.toFixed(1)} / {rec.end}
              {done ? '（停止）' : paused ? '（一時停止中）' : ''}
            </td>
          </tr>
          <tr>
            <th>輪の半径（金 / 青）</th>
            <td className="mono" data-testid="breath-radius">
              {last.r[0].toFixed(3)} / {last.r[1].toFixed(3)}（いまふくらんでいるのは{big === 0 ? '金' : '青'}
              ）
            </td>
          </tr>
          <tr>
            <th>二つの半径の二乗平均 √((R金² + R青²)/2)</th>
            <td className="mono" data-testid="breath-rms">
              {rmsRadius(last.r).toFixed(3)}
            </td>
          </tr>
          <tr>
            <th>輪の勢い（インパルス）÷ はじめ</th>
            <td className="mono" data-testid="breath-impulse">
              {(impulse(s) / rec.p0).toFixed(5)}
            </td>
          </tr>
          <tr>
            <th>くぐり抜け</th>
            <td className="mono" data-testid="breath-passes">
              {rec.passes.length} 回
              {rec.passes.length > 0 && `（時刻 ${rec.passes.map((t) => t.toFixed(2)).join('・')}）`}
            </td>
          </tr>
          <tr>
            <th>最初の半息（はじめ → 最初のくぐり抜け）</th>
            <td className="mono" data-testid="breath-half">
              {rec.half === null
                ? '測定中'
                : `長さ ${rec.passes[0]!.toFixed(2)}、半分変わるのは ${(100 * rec.half).toFixed(0)} % の時点`}
            </td>
          </tr>
          <tr>
            <th>最初のくぐり抜けのときの芯の太さ a（金 / 青）と a²R ÷ はじめ</th>
            <td className="mono" data-testid="breath-core">
              {gap > 2
                ? '間隔 3 以上は刻みで値が変わるので出さない'
                : rec.atPass === null
                  ? '測定中'
                  : `${rec.atPass.a[0].toFixed(3)} / ${rec.atPass.a[1].toFixed(3)}（${(
                      (rec.atPass.a[0] ** 2 * rec.atPass.r[0]) /
                      rec.a0 ** 2
                    ).toFixed(2)} / ${((rec.atPass.a[1] ** 2 * rec.atPass.r[1]) / rec.a0 ** 2).toFixed(2)}）`}
            </td>
          </tr>
          <tr>
            <th>穴の開き（最初のくぐり抜けまでの 半径 ÷ 芯の太さ の最小。1 で穴が閉じる）</th>
            <td className="mono" data-testid="breath-hole">
              {gap > 2 ? '—' : rec.atPass === null ? '測定中' : rec.holeMin.toFixed(1)}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>半径 1・同じ強さ・同じ向きの渦の輪を二つ、前後の間隔（1〜4）、芯の太さ 0.08。4
        と同じ、粘り気のない軸対称の流れの法則。「呼吸せよ」「入れ替われ」とはどこにも書いていません。
      </p>
      <p>
        <b>計算から出たもの：</b>
        交互にふくらみ・縮むこと、くぐり抜けの間隔、二乗平均が変わらないこと、芯の太さの入れ替わり、最初の半息の長さと形。
      </p>
      <p>
        <b>呼吸は鼓動になるか（試したこと）：</b>間隔 1 では、息はほぼ均等に変わります（半分変わるのは 48 %
        の時点）。間隔 2・3・4 では 66 %・79 %・87 % と、静かな時間が長くなり、最後に一気に入れ替わる、9
        の「止まっては一瞬で回る」に近い形になります。最初の半息の長さは 3.7・13.6・32・62 と大きく延びます。
        <b>起きなかったこと：</b>9
        のような「ロック（そろって止まる）」は、この範囲では起きませんでした。二つはいつか必ずくぐり抜け合います。また、穴は閉じず（半径
        ÷ 芯の太さは、最初のくぐり抜けまでの最小で、間隔 1 は約 6、間隔 2 は約 4）、☯ は出ません。
      </p>
      <More label="式と、言えること・言えないこと">
        <p className="muted small">
          保存する量：輪の勢い（インパルス）P = π Σ Γ r²（芯を表す 19
          本ずつの輪の全部で）は法則で厳密に保存し、表の値は 1.0000 から 0.0002 程度しか動きません。強さ Γ
          が同じ二つの輪なら、これは「二つの半径の二乗平均が変わらない」ことです。表の二乗平均は芯の中心だけで測るので、芯の太さが変わる分だけ（0.4
          % 以内）動きます。芯の体積 a²R は、間隔 1 では最初のくぐり抜けで数 %
          以内で保たれます（芯の形は小さな違いに敏感で、間隔 2 では計算する環境によって 4〜15 % ずれました）。
        </p>
        <p className="muted small">
          限界：最初のくぐり抜けまでの時刻は、どの間隔でも計算の刻みを半分にしても変わりません（間隔 5 でも
          105.2 と 105.6、半分変わる時点は 92 %。テストの外で一度測った値）。間隔 1 は 4
          回のくぐり抜けも芯の太さも、刻み 0.01 と 0.0025 でそろいます（ただし刻み 0.005 では時刻 18
          ごろから片方の芯だけ広がり、芯の形は小さな違いに敏感です）。間隔 2 では 2 回目のくぐり抜けが刻みで 1
          ほど動き、3 回目は 4 ほど動くので、2 回目のあとで止めています。間隔 3
          以上では芯が長い接近のあいだに崩れ、刻みで結果が変わるので、最初のくぐり抜けの少しあとで止め、芯の太さも出しません。斜めの図の線の太さは計算そのままで、最初のくぐり抜けより後は目安です（間隔
          3
          以上は描きません。断面の図で、芯からはがれた粒が見えることがあります）。軸のまわりで完全に対称な流れなので、輪が波打ってちぎれるような
          3D
          の崩れは出ません（実験では、くぐり抜けは数回で乱れることが多い）。これは二つの輪の模型で、肺や心臓の模型ではありません。
        </p>
      </More>
    </Section>
  )
}

/* ── plots ──────────────────────────────────────────────────────────────────────────── */

function RadiusPlot({ rec }: { rec: BreathRecord }) {
  const W = 300,
    H = 200,
    padL = 34,
    padB = 22,
    padT = 10,
    lo = 0.3,
    hi = 1.5
  const x = (t: number) => padL + ((W - padL - 8) * t) / rec.end
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo))
  const line = (f: (p: BreathSample) => number) =>
    rec.samples.map((p) => `${x(p.t).toFixed(1)},${y(f(p)).toFixed(1)}`).join(' ')
  return (
    <figure className="yy-plot">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="二つの輪の半径の時間変化"
        data-testid="breath-plot"
      >
        {[0.5, 1, 1.5].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - 8} y1={y(v)} y2={y(v)} stroke="#1c2330" />
            <text x={padL - 5} y={y(v) + 4} textAnchor="end" fontSize={10} fill="#8892a3">
              {v.toFixed(1)}
            </text>
          </g>
        ))}
        <line x1={padL} x2={W - 8} y1={H - padB} y2={H - padB} stroke="#5b6577" />
        <text x={W - 8} y={H - 6} textAnchor="end" fontSize={10} fill="#8892a3">
          時刻 {rec.end} →
        </text>
        {rec.passes.map((t) => (
          <line
            key={t}
            x1={x(t)}
            x2={x(t)}
            y1={H - padB}
            y2={H - padB - 6}
            stroke="#c8d2e0"
            strokeWidth={2}
          />
        ))}
        <polyline
          points={line((p) => rmsRadius(p.r))}
          fill="none"
          stroke="#8892a3"
          strokeWidth={2}
          strokeDasharray="4 3"
        />
        {[0, 1].map((k) => (
          <polyline key={k} points={line((p) => p.r[k]!)} fill="none" stroke={COLOR[k]} strokeWidth={2} />
        ))}
      </svg>
      <figcaption>
        <span style={{ color: COLOR[0] }}>━</span> 金の輪の半径 <span style={{ color: COLOR[1] }}>━</span>{' '}
        青の輪の半径 <span style={{ color: '#8892a3' }}>┅</span> 二乗平均
      </figcaption>
    </figure>
  )
}

function ShapePlot({ shapes }: { shapes: Record<number, { half: number; T: number }> }) {
  const W = 300,
    H = 200,
    padL = 34,
    padB = 22,
    padT = 14,
    lo = 0.4,
    hi = 1
  const x = (g: number) => padL + ((W - padL - 20) * (g - 0.6)) / 3.8
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo))
  const pts = BREATH_GAPS.filter((g) => shapes[g])
  return (
    <figure className="yy-plot">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="間隔と息の形" data-testid="breath-shape">
        {[0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line
              x1={padL}
              x2={W - 8}
              y1={y(v)}
              y2={y(v)}
              stroke={v === 0.5 ? '#5b6577' : '#1c2330'}
              strokeDasharray={v === 0.5 ? '4 3' : undefined}
            />
            <text x={padL - 5} y={y(v) + 4} textAnchor="end" fontSize={10} fill="#8892a3">
              {v.toFixed(2)}
            </text>
          </g>
        ))}
        <text x={W - 8} y={y(0.5) + 14} textAnchor="end" fontSize={10} fill="#8892a3">
          均等に変わる息
        </text>
        {BREATH_GAPS.map((g) => (
          <text key={g} x={x(g)} y={H - 6} textAnchor="middle" fontSize={10} fill="#8892a3">
            間隔 {g}
          </text>
        ))}
        {pts.length > 1 && (
          <polyline
            points={pts.map((g) => `${x(g)},${y(shapes[g]!.half)}`).join(' ')}
            fill="none"
            stroke="#e6be79"
            strokeWidth={2}
          />
        )}
        {pts.map((g) => (
          <g key={g}>
            <circle cx={x(g)} cy={y(shapes[g]!.half)} r={5} fill="#e6be79" stroke="#0b0f17" strokeWidth={2} />
            <text x={x(g)} y={y(shapes[g]!.half) - 9} textAnchor="middle" fontSize={10} fill="#c8d2e0">
              {(100 * shapes[g]!.half).toFixed(0)} %
            </text>
          </g>
        ))}
      </svg>
      <figcaption>息の形：半分変わる時点（このページで測定）</figcaption>
    </figure>
  )
}

/* ── drawing ────────────────────────────────────────────────────────────────────────── */

const zSpan = (gap: number) => Math.max(gap / 2, 0.6) + 0.5

/** the two rings from slightly above the axis; the stroke width is the true core size */
function drawOblique(c: CanvasRenderingContext2D, s: RingsState, p: BreathSample, gap: number) {
  const W = c.canvas.width,
    H = c.canvas.height
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  const tilt = 0.32,
    up = 0.95
  const sc = Math.min((W / 2 - 8) / 1.42, (H / 2 - 10) / (zSpan(gap) * up + 1.42 * tilt))
  const cx = W / 2,
    cy = H / 2
  // back halves first, then front halves, so a ring passing through the other looks right
  for (const front of [false, true])
    for (const k of [0, 1]) {
      const R = p.r[k]!,
        Y = cy - p.z[k]! * up * sc
      c.beginPath()
      c.ellipse(cx, Y, R * sc, R * tilt * sc, 0, front ? 0 : Math.PI, front ? Math.PI : 2 * Math.PI)
      // at spacing 3 and more the core sizes depend on the time step: no thickness is drawn
      c.lineWidth = gap > 2 ? 3 : Math.max(1.5, 2 * p.a[k]! * sc)
      c.lineCap = 'round'
      c.strokeStyle = COLOR[k]!
      c.globalAlpha = front ? 1 : 0.55
      c.stroke()
    }
  c.globalAlpha = 1
  c.fillStyle = '#8892a3'
  c.font = '11px sans-serif'
  c.fillText(`進む向き ↑   t = ${s.t.toFixed(1)}`, 8, H - 8)
}

/** the cut through the axis: z across (moving with the pair), r up and down */
function drawCut(c: CanvasRenderingContext2D, s: RingsState, rec: BreathRecord, gap: number) {
  const W = c.canvas.width,
    H = c.canvas.height
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  const zr = zSpan(gap)
  const sc = Math.min((W / 2 - 6) / zr, (H / 2 - 6) / 1.45)
  const cx = W / 2,
    cy = H / 2
  c.strokeStyle = '#2a3242'
  c.setLineDash([3, 4])
  c.beginPath()
  c.moveTo(6, cy)
  c.lineTo(W - 6, cy)
  c.stroke()
  c.setLineDash([])
  const zm = (() => {
    let a = 0,
      b = 0,
      wa = 0,
      wb = 0
    for (let i = 0; i < s.r.length; i++) {
      const g = Math.abs(s.g[i]!)
      if (s.ring[i] === 0) {
        a += g * s.z[i]!
        wa += g
      } else {
        b += g * s.z[i]!
        wb += g
      }
    }
    return (a / wa + b / wb) / 2
  })()
  // paths of the two core centres
  for (const k of [0, 1]) {
    c.strokeStyle = COLOR[k]!
    c.globalAlpha = 0.45
    c.lineWidth = 1
    for (const side of [1, -1]) {
      c.beginPath()
      rec.samples.forEach((p, i) => {
        const X = cx + p.z[k]! * sc,
          Y = cy - side * p.r[k]! * sc
        if (i === 0) c.moveTo(X, Y)
        else c.lineTo(X, Y)
      })
      c.stroke()
    }
  }
  c.globalAlpha = 1
  for (let i = 0; i < s.r.length; i++) {
    c.fillStyle = COLOR[s.ring[i]!]!
    for (const side of [1, -1]) {
      c.beginPath()
      c.arc(cx + (s.z[i]! - zm) * sc, cy - side * s.r[i]! * sc, 2, 0, 2 * Math.PI)
      c.fill()
    }
  }
  c.fillStyle = '#8892a3'
  c.font = '11px sans-serif'
  c.fillText('軸', 8, cy - 4)
  c.fillText('進む向き →', W - 70, H - 8)
}
