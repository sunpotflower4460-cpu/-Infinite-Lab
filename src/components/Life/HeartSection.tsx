import { useEffect, useMemo, useState } from 'react'
import {
  BLOOD_NU,
  newHeart,
  newObserver,
  observe,
  readRing,
  speedAt,
  stepHeart,
  strokeRatio,
  type HeartState,
  type Observer,
} from '../../life/heart'
import { More, Section, Tag } from '../Golden/Sections'
import { View3D, type Shape3D } from './View3D'

const ATRIAL = '#e6be79'
const VENTRICULAR = '#6d8ff0'
const SHEET = '#dce2eb'
const CORE = '#ff8a65'
/** Heart time simulated after the E-wave ends (s). */
const AFTER_S = 0.15
const FRAME_BUDGET_MS = 25
const DRAW_EVERY_MS = 100
const MERIDIANS = 16

interface Run {
  s: HeartState
  ob: Observer
  end: number
}

const newRun = (durationS: number, peakCmS: number, diameterCm: number): Run => {
  const s = newHeart({ durationS, peakCmS, diameterCm })
  return { s, ob: newObserver(s), end: durationS + AFTER_S }
}
const finished = (run: Run) => run.s.t >= run.end - 1e-9

export function HeartSection() {
  const [duration, setDuration] = useState(0.18)
  const [peak, setPeak] = useState(70)
  const [diameter, setDiameter] = useState(2.5)
  const [run, setRun] = useState<Run>(() => newRun(0.18, 70, 2.5))
  const [paused, setPaused] = useState(false)
  const [steps, setSteps] = useState(0)
  const restart = (d: number, p: number, D: number) => {
    setDuration(d)
    setPeak(p)
    setDiameter(D)
    setPaused(false)
    setRun(newRun(d, p, D))
    setSteps(0)
  }

  useEffect(() => {
    if (paused) return
    let raf = 0
    let drawn = 0
    const frame = () => {
      const t0 = performance.now()
      while (!finished(run) && performance.now() - t0 < FRAME_BUDGET_MS) {
        stepHeart(run.s)
        observe(run.s, run.ob)
      }
      if (finished(run) || t0 - drawn > DRAW_EVERY_MS) {
        drawn = t0
        setSteps(run.s.steps)
      }
      if (!finished(run)) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [run, paused])

  const { s, ob } = run
  const done = finished(run)
  const shapes = useMemo(() => heartShapes(s, ob), [s, ob, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const reading = useMemo(() => readRing(s, ob), [s, ob, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const U = speedAt(s.o, s.t)
  const LD = strokeRatio(s.o)
  const totalShed = (peak * peak * duration) / 4
  const Re = (peak * diameter) / BLOOD_NU

  return (
    <Section
      id="heart"
      n={3}
      title="心臓の渦の輪（左心室に入る血流）"
      gist={
        <>
          心臓が広がるとき、血液は左心房から僧帽弁の口を通って左心室へ一気に流れ込みます（E
          波）。口の縁で流れがはがれ、 その「ずれ」が巻き上がって<b>渦の輪（トーラス）</b>
          になります。縁から出る渦の量と、渦どうしが互いを動かす法則（ビオ・サバール）だけで、輪ができるか・どれくらいの大きさで・どれくらいの速さで進むかを計算します。
        </>
      }
      look={[
        <>
          白い線が口の縁から出た渦の膜、オレンジが巻き上がった輪の芯です。上が心房側、下が心尖（心臓の先）側です。
        </>,
        <>
          金色の粒は心房から来た血液、青い粒はもともと心室にいた血液です。輪の芯のまわりを
          <b>ぐるっと一周して戻ってくる</b>粒があるか、右の数で数えています。
        </>,
        <>
          E 波の長さを延ばすと、輪に入りきらない渦が後ろに尾を引くようになります（右の「輪に入った割合」）。
        </>,
      ]}
      figure={
        <div>
          <View3D
            shapes={shapes}
            fitKey={`${duration}-${peak}-${diameter}-${done}`}
            label="僧帽弁から流れ込む血液が作る渦の輪"
          />
          <CrossSection s={s} reading={reading} />
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => restart(duration, peak, diameter)}>もう一度流す</button>
            </div>
            <label className="room-slider">
              E 波の長さ {Math.round(duration * 1000)} ms（L/D {LD.toFixed(1)}）
              <input
                aria-label="E 波の長さ"
                type="range"
                min={0.1}
                max={0.4}
                step={0.01}
                value={duration}
                onChange={(e) => restart(Number(e.target.value), peak, diameter)}
              />
            </label>
            <label className="room-slider">
              E 波の最大の速さ {peak} cm/s
              <input
                aria-label="E 波の速さ"
                type="range"
                min={40}
                max={100}
                step={5}
                value={peak}
                onChange={(e) => restart(duration, Number(e.target.value), diameter)}
              />
            </label>
            <label className="room-slider">
              弁口の直径 {diameter.toFixed(1)} cm
              <input
                aria-label="弁口の直径"
                type="range"
                min={2}
                max={3.2}
                step={0.1}
                value={diameter}
                onChange={(e) => restart(duration, peak, Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="heart-table">
        <tbody>
          <tr>
            <th>時刻 / 流れ込む速さ</th>
            <td className="mono" data-testid="heart-status">
              {Math.round(s.t * 1000)} ms / {U.toFixed(0)} cm/s
              {done ? '（停止）' : paused ? '（一時停止中）' : ''}
            </td>
          </tr>
          <tr>
            <th>流れ込んだ長さ ÷ 弁口の直径 L/D</th>
            <td className="mono">
              {(s.stroke / diameter).toFixed(2)}（E 波全体で {LD.toFixed(2)}）
            </td>
          </tr>
          <tr>
            <th>レイノルズ数 U·D/ν</th>
            <td className="mono">
              {Math.round(Re).toLocaleString()}（ν = {BLOOD_NU} cm²/s、血液） <Tag kind="文献" />
            </td>
          </tr>
          <tr>
            <th>口の縁から出た渦の量 Γ</th>
            <td className="mono">
              {s.shed.toFixed(0)} / {totalShed.toFixed(0)} cm²/s
            </td>
          </tr>
          <tr>
            <th>そのうち輪に入った割合</th>
            <td className="mono" data-testid="heart-share">
              {reading && s.shed > 0
                ? `${Math.round((100 * reading.ringGamma) / s.shed)} %（${reading.ringGamma.toFixed(0)} cm²/s）`
                : '—'}{' '}
              <Tag kind="測定" />
            </td>
          </tr>
          <tr>
            <th>輪の直径 / 弁口の直径</th>
            <td className="mono" data-testid="heart-ring">
              {reading
                ? `${(2 * reading.rc).toFixed(2)} cm（${((2 * reading.rc) / diameter).toFixed(2)} 倍）`
                : '—'}
            </td>
          </tr>
          <tr>
            <th>輪の進む速さ（測定 / ケルビンの式）</th>
            <td className="mono" data-testid="heart-speed">
              {reading ? `${reading.speed.toFixed(0)} / ${reading.kelvin.toFixed(0)} cm/s` : '—'}
            </td>
          </tr>
          <tr>
            <th>芯のまわりを一周以上した血液の粒</th>
            <td className="mono" data-testid="heart-loops">
              {reading
                ? `${reading.looped} / ${s.tr.length} 粒（最大 ${reading.maxTurns.toFixed(1)} 周）`
                : '—'}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>弁口の直径（約 2.5 cm）、E 波の最大の速さ（約 70 cm/s）と長さ（約 180 ms）
        <Tag kind="文献" />
        。流れ込む口は真っすぐな管の出口で近似し、縁から出る渦の量は 1 秒あたり ½U²（縁をはさむ速さの差 U
        が、平均の速さ U/2 で運ばれる）としました。
      </p>
      <p>
        <b>計算から出たもの：</b>
        渦の膜が巻き上がるかどうか、輪の大きさ・速さ、輪に入る割合、血液の粒が芯のまわりを回るかどうか。「輪を作れ」とはどこにも書いていません。渦の一つひとつは、ほかのすべての渦が作る流れに乗って動くだけです。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          流れは軸のまわりで対称、粘り気なしとし、渦を同じ軸の円い輪の集まりで表します。輪どうしの速度は Lamb
          の流れの関数（完全楕円積分）から求め、近づきすぎで無限大にならないよう芯を弁口半径の 0.2
          倍だけぼかしています（Krasny の方法）。管の壁には、中を速さ U(t)
          で流すための渦を貼っています。時間は 1 ms 刻み（2
          段のルンゲ・クッタ）。輪の範囲は「輪と一緒に動く人から見て閉じた流線の内側」で決め、速さはその芯の動きから測ります。ケルビンの式は
          U = Γ/(4πR)·(ln(8R/a) − 0.558)（芯がガウス分布のとき、Saffman）。
        </p>
        <p className="muted small">
          限界：左心室の壁を入れていません（実際の心室は直径 5 cm
          ほどで、輪は壁のすぐ近くを進みます）。実際の弁は片側の弁尖が長いため、輪は斜めにかたよります。ここでは左右対称で、輪のゆがみや崩れ方、粘り気による減衰は出ません。芯のぼかし方を
          0.15〜0.3 倍の間で変えると、輪の大きさは数 %、速さは最大で 3 割ほど変わります。
        </p>
      </More>
    </Section>
  )
}

/** Revolve the meridian picture (sheet, core, tube, tracers) into 3D; the flow points down (−z). */
function heartShapes(s: HeartState, ob: Observer): Shape3D[] {
  const shapes: Shape3D[] = []
  const az = Array.from({ length: MERIDIANS }, (_, k) => (2 * Math.PI * k) / MERIDIANS)
  // sheet: from the edge, newest element first
  const mer: [number, number][] = [[s.R0, 0]]
  for (let i = s.n - 1; i >= 0; i--) mer.push([s.r[i]!, s.z[i]!])
  if (mer.length > 1) {
    const seg: number[] = []
    for (const th of az) {
      const c = Math.cos(th),
        sn = Math.sin(th)
      for (let k = 1; k < mer.length; k++)
        seg.push(
          mer[k - 1]![0] * c,
          mer[k - 1]![0] * sn,
          -mer[k - 1]![1],
          mer[k]![0] * c,
          mer[k]![0] * sn,
          -mer[k]![1],
        )
    }
    shapes.push({ kind: 'segments', points: new Float32Array(seg), color: SHEET, opacity: 0.35 })
  }
  // tube (the inflow tract), faint
  const tube: number[] = []
  for (const zc of [0, -0.25, -0.5, -0.75, -1].map((f) => f * 2 * s.o.diameterCm)) circle(tube, s.R0, zc, 48)
  shapes.push({ kind: 'segments', points: new Float32Array(tube), color: '#5b6577', opacity: 0.45 })
  // core
  const c = ob.core[ob.core.length - 1]
  if (c && c.zc > 0) {
    const core: number[] = []
    circle(core, c.rc, c.zc, 96)
    shapes.push({ kind: 'segments', points: new Float32Array(core), color: CORE })
  }
  // tracers
  for (const [kind, color] of [
    [0, ATRIAL],
    [1, VENTRICULAR],
  ] as const) {
    const pts: number[] = []
    for (let i = 0; i < s.tr.length; i++)
      if (s.tkind[i] === kind) {
        const th = s.tth[i]!
        pts.push(s.tr[i]! * Math.cos(th), s.tr[i]! * Math.sin(th), -s.tz[i]!)
      }
    shapes.push({ kind: 'points', points: new Float32Array(pts), color, size: 3 })
  }
  return shapes
}

function circle(out: number[], r: number, z: number, n: number) {
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n,
      b = (2 * Math.PI * (k + 1)) / n
    out.push(r * Math.cos(a), r * Math.sin(a), -z, r * Math.cos(b), r * Math.sin(b), -z)
  }
}

/** The cut through the axis: sheet, tube walls, core and tracers (cm; the flow points down). */
function CrossSection({ s, reading }: { s: HeartState; reading: ReturnType<typeof readRing> }) {
  const D = s.o.diameterCm
  const top = -1.2 * D,
    bottom = 4.4 * D,
    half = 1.6 * D
  const sheet = [`${s.R0},0`]
  for (let i = s.n - 1; i >= 0; i--) sheet.push(`${s.r[i]!.toFixed(3)},${s.z[i]!.toFixed(3)}`)
  const mirror = sheet.map((p) => {
    const [r, z] = p.split(',')
    return `${-Number(r)},${z}`
  })
  const w = 0.012 * D
  return (
    <figure className="heart-cut">
      <figcaption>軸を通る断面（左右は同じ輪の両側）</figcaption>
      <svg
        viewBox={`${-half} ${top} ${2 * half} ${bottom - top}`}
        role="img"
        aria-label="渦の輪の断面：口の縁から出た渦の膜、輪の芯、血液の粒"
        data-testid="heart-cut"
      >
        <rect x={-half} y={top} width={2 * half} height={bottom - top} fill="#04050a" />
        <line x1={-s.R0} x2={-s.R0} y1={top} y2={0} stroke="#5b6577" strokeWidth={3 * w} />
        <line x1={s.R0} x2={s.R0} y1={top} y2={0} stroke="#5b6577" strokeWidth={3 * w} />
        <line
          x1={0}
          x2={0}
          y1={top}
          y2={bottom}
          stroke="#232b38"
          strokeWidth={w}
          strokeDasharray={`${4 * w} ${4 * w}`}
        />
        {Array.from(s.tr, (r, i) => (
          <g key={i} fill={s.tkind[i] === 0 ? ATRIAL : VENTRICULAR}>
            <circle cx={r} cy={s.tz[i]!} r={2.2 * w} />
            <circle cx={-r} cy={s.tz[i]!} r={2.2 * w} />
          </g>
        ))}
        <polyline points={sheet.join(' ')} fill="none" stroke={SHEET} strokeWidth={1.5 * w} />
        <polyline points={mirror.join(' ')} fill="none" stroke={SHEET} strokeWidth={1.5 * w} />
        {reading && (
          <g fill="none" stroke={CORE} strokeWidth={2 * w}>
            <circle cx={reading.rc} cy={reading.zc} r={5 * w} />
            <circle cx={-reading.rc} cy={reading.zc} r={5 * w} />
          </g>
        )}
      </svg>
    </figure>
  )
}
