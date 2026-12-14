import { useEffect, useMemo, useState } from 'react'
import {
  cores,
  newRings,
  newRingsObserver,
  observeRings,
  RING_DEFAULTS,
  stepRings,
  type RingsMode,
  type RingsObserver,
  type RingsState,
} from '../../life/rings'
import { More, Section } from '../Golden/Sections'
import { View3D, type Shape3D } from './View3D'

const COLOR = ['#e6be79', '#6d8ff0'] as const
const FRAME_BUDGET_MS = 25
const DRAW_EVERY_MS = 80

interface Run {
  s: RingsState
  ob: RingsObserver
  end: number
}
const newRun = (mode: RingsMode, core: number, gap: number): Run => {
  const s = newRings({ mode, core, gap })
  return { s, ob: newRingsObserver(s), end: RING_DEFAULTS[mode].end }
}
const finished = (run: Run) => run.s.t >= run.end - 1e-9

export function RingsSection() {
  const [mode, setMode] = useState<RingsMode>('leapfrog')
  const [core, setCore] = useState<number>(RING_DEFAULTS.leapfrog.core)
  const [gap, setGap] = useState<number>(RING_DEFAULTS.leapfrog.gap)
  const [run, setRun] = useState<Run>(() =>
    newRun('leapfrog', RING_DEFAULTS.leapfrog.core, RING_DEFAULTS.leapfrog.gap),
  )
  const [paused, setPaused] = useState(false)
  const [steps, setSteps] = useState(0)
  const restart = (m: RingsMode, c: number, g: number) => {
    setMode(m)
    setCore(c)
    setGap(g)
    setPaused(false)
    setRun(newRun(m, c, g))
    setSteps(0)
  }

  useEffect(() => {
    if (paused) return
    let raf = 0
    let drawn = 0
    const frame = () => {
      const t0 = performance.now()
      while (!finished(run) && performance.now() - t0 < FRAME_BUDGET_MS) {
        stepRings(run.s)
        observeRings(run.s, run.ob)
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
  const [a, b] = cores(s)
  const shapes = useMemo(() => ringShapes(s), [s, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const headOn = mode === 'head-on'

  return (
    <Section
      id="rings"
      n={4}
      title="二つの渦の輪（向かい合う・前後に並ぶ）"
      gist={
        <>
          3 と同じ法則で、渦の輪を二つだけ置きます。<b>逆向き</b>
          に回る輪を向かい合わせると、ぶつからずに寄り添って
          <b>大きな円へ広がり</b>ます。<b>同じ向き</b>の輪を前後に並べると、後ろの輪が前の輪をくぐり抜けて
          <b>入れ替わり続け</b>
          ます（馬跳び）。どちらも「そうなれ」とは書いておらず、二つの輪が互いに作る流れだけで決まります。
        </>
      }
      look={[
        <>金色と青の粒は、それぞれの輪がはじめに抱えていた流体です。</>,
        <>
          「ふたりの中心から」の図は、二つの芯の真ん中に目を置いて断面を見たものです。同じ向きのとき、二つの塊が互いのまわりを回る様子が見えます。
        </>,
        <>
          「真上から」の図は、軸のまわりで対称なので必ず同心円になります。同じ向きのときは、金と青が内側・外側を入れ替えます。
        </>,
      ]}
      figure={
        <div>
          <View3D
            shapes={shapes}
            fitKey={`${mode}-${core}-${gap}-${done}`}
            label="二つの渦の輪と、それぞれが抱える流体"
          />
          <div className="rings-cuts">
            <Scatter s={s} view="cut" />
            <Scatter s={s} view="pair" />
            <Scatter s={s} view="top" />
          </div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="二つの輪の向き">
              <button
                aria-pressed={mode === 'head-on'}
                onClick={() =>
                  restart('head-on', RING_DEFAULTS['head-on'].core, RING_DEFAULTS['head-on'].gap)
                }
              >
                逆向き（向かい合う）
              </button>
              <button
                aria-pressed={mode === 'leapfrog'}
                onClick={() => restart('leapfrog', RING_DEFAULTS.leapfrog.core, RING_DEFAULTS.leapfrog.gap)}
              >
                同じ向き（前後に並ぶ）
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => restart(mode, core, gap)}>はじめから</button>
            </div>
            <label className="room-slider">
              芯の太さ {core.toFixed(2)} R
              <input
                aria-label="芯の太さ"
                type="range"
                min={0.05}
                max={0.2}
                step={0.01}
                value={core}
                onChange={(e) => restart(mode, Number(e.target.value), gap)}
              />
            </label>
            <label className="room-slider">
              二つの輪の間隔 {gap.toFixed(1)} R
              <input
                aria-label="輪の間隔"
                type="range"
                min={headOn ? 1.5 : 0.5}
                max={headOn ? 5 : 1.5}
                step={0.1}
                value={gap}
                onChange={(e) => restart(mode, core, Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="rings-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="rings-status">
              {s.t.toFixed(1)} / {run.end}
              {done ? '（停止）' : paused ? '（一時停止中）' : ''}
            </td>
          </tr>
          <tr>
            <th>輪の半径（金 / 青）</th>
            <td className="mono" data-testid="rings-radius">
              {a.r.toFixed(2)} / {b.r.toFixed(2)} R
            </td>
          </tr>
          {headOn ? (
            <>
              <tr>
                <th>二つの芯の距離</th>
                <td className="mono">{Math.hypot(a.r - b.r, a.z - b.z).toFixed(2)} R</td>
              </tr>
              <tr>
                <th>はじめと比べた円の大きさ</th>
                <td className="mono" data-testid="rings-growth">
                  {ob.maxRadius.toFixed(2)} 倍
                </td>
              </tr>
            </>
          ) : (
            <>
              <tr>
                <th>くぐり抜けた回数</th>
                <td className="mono" data-testid="rings-passes">
                  {ob.passes.length} 回
                  {ob.passes.length > 0 && `（時刻 ${ob.passes.map((t) => t.toFixed(1)).join('・')}）`}
                </td>
              </tr>
              <tr>
                <th>断面で、二つの芯が互いのまわりを回った数</th>
                <td className="mono" data-testid="rings-orbit">
                  {(Math.abs(ob.orbit) / (2 * Math.PI)).toFixed(2)} 周
                </td>
              </tr>
            </>
          )}
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>半径 1 の輪を二つ、強さ（循環）は同じ大きさで、逆向きか同じ向き。芯の太さと間隔。3
        と同じ、粘り気のない軸対称の流れの法則。
      </p>
      <p>
        <b>計算から出たもの：</b>
        逆向きの輪が止まって広がること、同じ向きの輪がくぐり抜けて入れ替わること、その周期、芯が互いのまわりを回ること。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          それぞれの芯を、ガウス分布の渦を 19 本の輪で表したもの（中心＋6＋12）にし、3
          と同じ輪どうしの速度で動かします（2 段のルンゲ・クッタ）。逆向きの場合は z = 0
          をはさんでぴったり鏡写しから始まり、法則もその対称を保つので、計算の丸め誤差で対称が崩れないよう毎ステップ鏡写しにそろえています。保存量の「インパルス」π
          Σ Γ r² は、同じ向きで 30 の時間のあいだに 0.02 % しか変わりません。
        </p>
        <p className="muted small">
          限界：軸のまわりで完全に対称な流れなので、<b>真上から見ると必ず同心円</b>
          になり、渦を巻くような S
          字の模様は原理的に出ません。それが出るには、輪の周りを回る流れ（旋回）や傾きなど、対称を崩すものが要ります（ここでは入れていません）。実験では、ぶつかって広がった輪はやがて波打ち、小さな輪にちぎれますが、それは
          3D の計算でないと出ません。逆向きは半径が 5 倍ほどになるまで、同じ向きは時刻 30
          まで追います。同じ向きでも、芯が太い・間隔が狭いと、数回くぐったあと入れ替わりが乱れます。
        </p>
      </More>
    </Section>
  )
}

function ringShapes(s: RingsState): Shape3D[] {
  const shapes: Shape3D[] = []
  const [a, b] = cores(s)
  const zMid = s.o.mode === 'head-on' ? 0 : (a.z + b.z) / 2
  ;[a, b].forEach((c, k) => {
    const seg: number[] = []
    const n = 128
    for (let i = 0; i < n; i++) {
      const u = (2 * Math.PI * i) / n,
        v = (2 * Math.PI * (i + 1)) / n
      seg.push(
        c.r * Math.cos(u),
        c.r * Math.sin(u),
        c.z - zMid,
        c.r * Math.cos(v),
        c.r * Math.sin(v),
        c.z - zMid,
      )
    }
    shapes.push({ kind: 'segments', points: new Float32Array(seg), color: COLOR[k]! })
    const pts: number[] = []
    for (let i = 0; i < s.tr.length; i++)
      if (s.tring[i] === k) {
        const th = s.tth[i]!
        pts.push(s.tr[i]! * Math.cos(th), s.tr[i]! * Math.sin(th), s.tz[i]! - zMid)
      }
    shapes.push({ kind: 'points', points: new Float32Array(pts), color: COLOR[k]!, size: 2.5, opacity: 0.8 })
  })
  return shapes
}

const TITLES = { cut: '軸を通る断面', pair: 'ふたりの中心から', top: '真上から' } as const

/** Tracers in the cut through the axis, around the pair's midpoint, or seen from above. */
function Scatter({ s, view }: { s: RingsState; view: 'cut' | 'pair' | 'top' }) {
  const [a, b] = cores(s)
  const R = Math.max(1.6, 1.25 * Math.max(a.r, b.r))
  const zMid = s.o.mode === 'head-on' ? 0 : (a.z + b.z) / 2
  // coordinates below are relative to the pair's mid-height, so only x needs a centre
  let cx = 0,
    half = R
  if (view === 'pair') {
    cx = (a.r + b.r) / 2
    half = Math.max(0.6, 0.8 * Math.hypot(a.r - b.r, a.z - b.z))
  }
  const dot = half * 0.012
  const pts: { x: number; y: number; k: number }[] = []
  for (let i = 0; i < s.tr.length; i++) {
    const r = s.tr[i]!,
      z = s.tz[i]! - zMid,
      k = s.tring[i]!
    if (view === 'top') pts.push({ x: r * Math.cos(s.tth[i]!), y: r * Math.sin(s.tth[i]!), k })
    else {
      pts.push({ x: r, y: -z, k })
      if (view === 'cut') pts.push({ x: -r, y: -z, k })
    }
  }
  return (
    <figure className="rings-cut">
      <figcaption>{TITLES[view]}</figcaption>
      <svg
        viewBox={`${cx - half} ${-half} ${2 * half} ${2 * half}`}
        role="img"
        aria-label={`二つの渦の輪の流体：${TITLES[view]}`}
        data-testid={`rings-${view}`}
      >
        <rect x={cx - half} y={-half} width={2 * half} height={2 * half} fill="#04050a" />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={dot} fill={COLOR[p.k]} />
        ))}
      </svg>
    </figure>
  )
}
