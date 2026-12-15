import { useEffect, useMemo, useState } from 'react'
import {
  newSwirl,
  readSwirl,
  stepSwirl,
  vortexLine,
  type SwirlPairing,
  type SwirlReading,
  type SwirlState,
} from '../../life/swirl'
import { More, Section } from '../Golden/Sections'
import { cutSenses, SwirlFlowCut } from './SwirlFlowCut'
import { View3D, type Shape3D } from './View3D'

const COLOR = ['#e6be79', '#6d8ff0'] as const
const FRAME_BUDGET_MS = 25
const DRAW_EVERY_MS = 150
const END: Record<SwirlPairing, number> = { single: 30, mirror: 10, counter: 10 }
const LINE_STARTS = 6

interface Run {
  s: SwirlState
  end: number
  /** helicity at the start, for the share that is left */
  h0: [number, number, number]
  /** the largest swirl speed at the start, for the colour scale of the cut */
  u0: number
}
const newRun = (pairing: SwirlPairing, swirl: number): Run => {
  const s = newSwirl({ pairing, swirl })
  let u0 = 1e-9
  for (let j = 0; j <= s.NZ; j++)
    for (let i = 1; i <= s.NR; i++) u0 = Math.max(u0, Math.abs(s.C[j * (s.NR + 1) + i]! / (i * s.dr)))
  return { s, end: END[pairing], h0: readSwirl(s).helicity, u0 }
}
const finished = (run: Run) => run.s.t >= run.end - 1e-9

/** degrees round the axis per turn round the core, with the sign of the handedness */
const fmtTwist = (tw: number) =>
  Number.isFinite(tw) ? `${tw > 0 ? '+' : ''}${(tw * 360).toFixed(0)}°` : '巻かない'
/** mean angle round the axis of one ring's dye, from where it started */
function dyeTurn(s: SwirlState, k: number): number {
  let sum = 0,
    n = 0
  for (let i = 0; i < s.tr.length; i++)
    if (s.tring[i] === k) {
      sum += s.tth[i]! - k * Math.PI
      n++
    }
  return n ? sum / n : 0
}

export function SwirlSection() {
  const [pairing, setPairing] = useState<SwirlPairing>('mirror')
  const [swirl, setSwirl] = useState(1.5)
  const [run, setRun] = useState<Run>(() => newRun('mirror', 1.5))
  const [paused, setPaused] = useState(false)
  const [steps, setSteps] = useState(0)
  const restart = (p: SwirlPairing, w: number) => {
    setPairing(p)
    setSwirl(w)
    setPaused(false)
    setRun(newRun(p, w))
    setSteps(0)
  }

  useEffect(() => {
    if (paused) return
    let raf = 0
    let drawn = 0
    const frame = () => {
      const t0 = performance.now()
      while (!finished(run) && performance.now() - t0 < FRAME_BUDGET_MS) stepSwirl(run.s)
      if (finished(run) || t0 - drawn > DRAW_EVERY_MS) {
        drawn = t0
        setSteps(run.s.steps)
      }
      if (!finished(run)) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [run, paused])

  const { s } = run
  const done = finished(run)
  const reading = useMemo(() => readSwirl(s), [s, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => drawLines(s, reading), [s, reading])
  const shapes = useMemo(() => swirlShapes(s, lines, reading), [s, lines, reading])
  const pair = pairing !== 'single'
  const [a, b] = reading.rings
  const share = (x: number, x0: number) => (Math.abs(x0) > 1e-9 ? `${((100 * x) / x0).toFixed(0)} %` : '—')
  const deg = (x: number) => `${x >= 0 ? '+' : ''}${((x * 180) / Math.PI).toFixed(0)}°`

  return (
    <Section
      id="swirl"
      n={5}
      title="旋回する渦の輪（右巻き・左巻きの二つ）"
      gist={
        <>
          4 の輪に、輪そのものが軸のまわりを<b>旋回</b>
          する流れを足します。すると渦の線（渦がどちら向きに回っているかを結んだ線）は、輪の芯のまわりを巻く
          <b>らせん</b>になり、トーラスを線で描いたような形になります。らせんには
          <b>右巻き（金）と左巻き（青）</b>があります。<b>鏡写し</b>
          では二つの輪が同じ向きに旋回し、巻きが反対（＋と−）。
          <b>逆旋回</b>では旋回が反対で、巻きは同じになります。
        </>
      }
      look={[
        <>3D の細い線が渦の線です。一本の線が、芯のまわりを回りながら軸のまわりも進みます。</>,
        <>
          粒は「染料」です。金は手前の断面（θ = 0）、青は反対側の断面（θ =
          180°）にだけ置きました。旋回で、染料が軸のまわりを流れていきます。
        </>,
        <>
          「軸を通る断面の流れ」は計算した流れそのものです。一つの輪が軸の左右に二回現れ、同じ側から見ると
          <b>回る向きも、手前・奥も左右で反対</b>になります。二つの輪のときは芯が 4 つ見えます。
        </>,
        <>
          「真上から」は渦の線と染料を上から見た図です。巻き方の左右は、真上から見た向きでは分からず、線を芯に沿って追うと分かります。
        </>,
      ]}
      figure={
        <div>
          <View3D shapes={shapes} fitKey={`${pairing}-${swirl}`} label="旋回する渦の輪の渦の線と染料" />
          <SwirlFlowCut s={s} reading={reading} u0={run.u0} />
          <div className="rings-cuts">
            <Plot s={s} lines={lines} view="cut" />
            <Plot s={s} lines={lines} view="top" />
          </div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="二つの輪の組み合わせ">
              <button aria-pressed={pairing === 'single'} onClick={() => restart('single', swirl)}>
                一つだけ
              </button>
              <button aria-pressed={pairing === 'mirror'} onClick={() => restart('mirror', swirl)}>
                鏡写し（巻きが反対）
              </button>
              <button aria-pressed={pairing === 'counter'} onClick={() => restart('counter', swirl)}>
                逆旋回（巻きが同じ）
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => restart(pairing, swirl)}>はじめから</button>
            </div>
            <label className="room-slider">
              旋回の強さ {swirl.toFixed(1)}
              <input
                aria-label="旋回の強さ"
                type="range"
                min={0.5}
                max={3}
                step={0.1}
                value={swirl}
                onChange={(e) => restart(pairing, Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="swirl-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="swirl-status">
              {s.t.toFixed(1)} / {run.end}
              {done ? '（停止）' : paused ? '（一時停止中）' : ''}
            </td>
          </tr>
          <tr>
            <th>輪の半径{pair && '（金 / 青）'}</th>
            <td className="mono" data-testid="swirl-radius">
              {a ? a.r.toFixed(2) : '—'}
              {pair && ` / ${b ? b.r.toFixed(2) : '—'}`} R
            </td>
          </tr>
          <tr>
            <th>巻き：芯を 1 周するあいだに軸のまわりを進む角度{pair && '（金 / 青）'}</th>
            <td className="mono" data-testid="swirl-twist">
              {lines.twist.map(fmtTwist).join(' / ')}
            </td>
          </tr>
          <tr>
            <th>染料が軸のまわりを回った角度{pair && '（金 / 青）'}</th>
            <td className="mono" data-testid="swirl-dye">
              {deg(dyeTurn(s, 0))}
              {pair && ` / ${deg(dyeTurn(s, 1))}`}
            </td>
          </tr>
          <tr>
            <th>断面の芯（上から、左から）</th>
            <td className="mono" data-testid="swirl-cut-senses">
              {cutSenses(s, reading)}
            </td>
          </tr>
          <tr>
            <th>ヘリシティ{pair ? '（金の側 / 青の側 / 合計）' : ''}</th>
            <td className="mono" data-testid="swirl-helicity">
              {pair ? reading.helicity.map((h) => h.toFixed(2)).join(' / ') : reading.helicity[2].toFixed(2)}
              <span className="muted">
                （はじめの {share(reading.helicity[pair ? 0 : 2], run.h0[pair ? 0 : 2])}）
              </span>
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>半径 1
        の渦の輪（一つ、または向かい合う二つ）と、芯の中だけにある旋回。二つのときは、二つ目を z = 0
        の鏡に映したもの（鏡写し）か、直径のまわりに 180°
        回したもの（逆旋回）。粘り気のある流体の法則（ナビエ・ストークス方程式、軸対称、旋回あり）。染料を置いた場所。
      </p>
      <p>
        <b>計算から出たもの：</b>
        渦の線がらせんになること、その巻きの向きと角度、輪の動きと広がり、染料の流れ方、ヘリシティの減り方。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          格子（半径方向 96 × 軸方向 256）の上で、η = ω<sub>θ</sub>/r、C = r u<sub>θ</sub>、流れ関数 ψ の 3
          つを解きます。Dη/Dt = (1/r⁴) ∂(C²)/∂z + ν∇̃²η、DC/Dt = ν(C<sub>rr</sub> − C<sub>r</sub>/r + C
          <sub>zz</sub>)、ψ<sub>rr</sub> − ψ<sub>r</sub>/r + ψ<sub>zz</sub> =
          −r²η。旋回は流体と一緒に運ばれ、旋回が z 方向に変わるところで渦の線が傾いて新しい ω<sub>θ</sub>{' '}
          が生まれます。ψ は z の正弦変換と r
          の三重対角で厳密に解き、移流はセミ・ラグランジュ法、粘性は陽解法。レイノルズ数 Γ/ν =
          2000、単位は輪の半径 1・循環 1。
        </p>
        <p className="muted small">
          ヘリシティ（∫u·ω
          dV、渦の線どうしの絡み）は粘り気のない流れなら保存しますが、ここでは減ります。格子を細かく・粘性を小さくすると減りは小さくなります（時刻
          6 までに残る割合：Re 2000 で 73 %、Re 10000 で 89 %、さらに格子 128 × 512 で 93 %）。
        </p>
        <p className="muted small">
          限界：軸のまわりに完全に対称な流れです。鏡写しと逆旋回では、旋回の向きは C²
          でしか輪の動きに効かないので、
          <b>輪の動きはまったく同じ</b>
          になり、違うのは巻きの向きと染料の回る向きだけです。実際の旋回する輪は、ぶつかると波打ってちぎれますが、それは
          3D の計算でないと出ません。輪が箱の壁（半径 3）に近づく前の時刻 10 で止めます。
        </p>
      </More>
    </Section>
  )
}

interface Lines {
  /** per ring: polylines (xyz) */
  paths: number[][][]
  /** per ring: the twist of the line through the middle of the core */
  twist: number[]
}

function drawLines(s: SwirlState, reading: SwirlReading): Lines {
  const paths: number[][][] = [],
    twist: number[] = []
  const a = s.o.core
  reading.rings.forEach((core) => {
    const tw = vortexLine(s, core, a / 2).twist
    twist.push(tw)
    const turns = Number.isFinite(tw) ? Math.min(14, 1 / Math.abs(tw) + 0.25) : 0
    const ring: number[][] = []
    for (let i = 0; i < LINE_STARTS; i++)
      // the lines start round the core, evenly spaced, so they lie side by side on one torus
      ring.push(vortexLine(s, core, 0.7 * a, 0, turns, 1, (2 * Math.PI * i) / LINE_STARTS).points)
    paths.push(ring)
  })
  return { paths, twist }
}

/** In 3D a single ring is drawn in a frame that travels with it; a pair stays centred on z = 0. */
function swirlShapes(s: SwirlState, lines: Lines, reading: SwirlReading): Shape3D[] {
  const shapes: Shape3D[] = []
  const zMid = s.o.pairing === 'single' ? (reading.rings[0]?.z ?? 0) : 0
  const shift = (p: number[]) => {
    const out = Float32Array.from(p)
    for (let i = 2; i < out.length; i += 3) out[i]! -= zMid
    return out
  }
  lines.paths.forEach((ring, k) => {
    for (const p of ring) shapes.push({ kind: 'line', points: shift(p), color: COLOR[k]!, opacity: 0.9 })
    const pts: number[] = []
    for (let i = 0; i < s.tr.length; i++)
      if (s.tring[i] === k) {
        const th = s.tth[i]!
        pts.push(s.tr[i]! * Math.cos(th), s.tr[i]! * Math.sin(th), s.tz[i]! - zMid)
      }
    shapes.push({
      kind: 'points',
      points: Float32Array.from(pts),
      color: COLOR[k]!,
      size: 2.5,
      opacity: 0.55,
    })
  })
  return shapes
}

const TITLES = { cut: '軸を通る断面（芯のまわり）', top: '真上から' } as const

/**
 * Dye in a half-plane through the axis, round the cores (each tracer at its own r and z, whatever
 * its angle), or dye and vortex lines seen from above.
 */
function Plot({ s, lines, view }: { s: SwirlState; lines: Lines; view: 'cut' | 'top' }) {
  let cx = 0,
    cy = 0,
    half = 1.6
  if (view === 'top') for (let i = 0; i < s.tr.length; i++) half = Math.max(half, 1.15 * s.tr[i]!)
  else {
    for (let i = 0; i < s.tr.length; i++) {
      cx += s.tr[i]! / s.tr.length
      cy -= s.tz[i]! / s.tr.length
    }
    half = 0.5
    for (let i = 0; i < s.tr.length; i++)
      half = Math.max(half, 1.15 * Math.abs(s.tr[i]! - cx), 1.15 * Math.abs(-s.tz[i]! - cy))
  }
  const dot = half * 0.012
  const pts: { x: number; y: number; k: number }[] = []
  for (let i = 0; i < s.tr.length; i++) {
    const r = s.tr[i]!,
      th = s.tth[i]!,
      k = s.tring[i]!
    if (view === 'top') pts.push({ x: r * Math.cos(th), y: -r * Math.sin(th), k })
    else pts.push({ x: r, y: -s.tz[i]!, k })
  }
  return (
    <figure className="rings-cut">
      <figcaption>{TITLES[view]}</figcaption>
      <svg
        viewBox={`${cx - half} ${cy - half} ${2 * half} ${2 * half}`}
        role="img"
        aria-label={`旋回する渦の輪：${TITLES[view]}`}
        data-testid={`swirl-${view}`}
      >
        <rect x={cx - half} y={cy - half} width={2 * half} height={2 * half} fill="#04050a" />
        {view === 'top' &&
          lines.paths.map((ring, k) =>
            ring.map((p, j) => (
              <polyline
                key={`${k}-${j}`}
                points={toTop(p)}
                fill="none"
                stroke={COLOR[k]}
                strokeOpacity={0.45}
                strokeWidth={half * 0.006}
              />
            )),
          )}
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={dot} fill={COLOR[p.k]} />
        ))}
      </svg>
    </figure>
  )
}

const toTop = (p: number[]) => {
  const out: string[] = []
  for (let i = 0; i < p.length; i += 3) out.push(`${p[i]!.toFixed(3)},${(-p[i + 1]!).toFixed(3)}`)
  return out.join(' ')
}
