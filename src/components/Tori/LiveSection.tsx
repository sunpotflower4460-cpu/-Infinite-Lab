import { useEffect, useMemo, useRef, useState } from 'react'
import type { WindRequest, WindSnapshot } from '../../workers/wind.worker'
import { cube, inside, tubes } from '../../tori/tube'
import { More, Section } from '../Golden/Sections'
import { View3D, type Shape3D } from '../Life/View3D'

const PURPLE = [0.5, 0.17, 0.72] as const
const BLUE = [0.16, 0.25, 0.45] as const
const JET = 7

export function LiveSection() {
  const [snap, setSnap] = useState<WindSnapshot | null>(null)
  const [wind, setWind] = useState(0.9)
  const [on, setOn] = useState(true)
  const [hole, setHole] = useState(false)
  const [playing, setPlaying] = useState(true)
  const [seed, setSeed] = useState(1)
  const worker = useRef<Worker | null>(null)
  const now = useRef({ W: 0.9, jet: 0 })
  now.current = { W: on ? wind : 0, jet: hole ? JET : 0 }
  const send = (m: WindRequest) => worker.current?.postMessage(m)

  useEffect(() => {
    const w = new Worker(new URL('../../workers/wind.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<WindSnapshot>) => setSnap(e.data)
    setPlaying(true)
    w.postMessage({ cmd: 'start', seed, ...now.current } satisfies WindRequest)
    return () => w.terminate()
  }, [seed])
  useEffect(() => send({ cmd: 'set', W: on ? wind : 0, jet: hole ? JET : 0 }), [wind, on, hole])
  useEffect(() => send({ cmd: 'play', on: playing }), [playing])

  const shapes = useMemo<Shape3D[]>(() => {
    const N = snap?.N ?? 40
    const out = [cube(N)]
    if (hole) out.push(channel(N))
    if (snap?.curves.length)
      out.push(
        tubes(
          snap.curves.map((c) => ({
            points: inside(c.points, N),
            colour: c.ring ? PURPLE : BLUE,
            radius: c.ring ? 0.75 : 0.35,
          })),
        ),
      )
    return out
  }, [snap, hole])

  const rings = snap ? snap.curves.filter((c) => c.ring).length : 0
  const gone = snap !== null && snap.t > 30 && snap.curves.length === 0
  return (
    <Section
      id="tori-live"
      n={1}
      title="風を吹かせて、輪を生かしてみる（その場で計算）"
      gist={
        <>
          紫の輪が<b>小さなトーラス</b>
          です。風（餌）がある間は、輪が太り、ねじれ、切れて数が増え、また減ります。 風を止めると、輪は縮んで
          <b>全部消えます</b>。
        </>
      }
      look={[
        <>
          はじめは、置いた形のない<b>ざわざわ（白）</b>
          です。しばらくすると、残った渦が輪になって見えてきます。
        </>,
        <>
          <b>「風を止める」</b>を押して、輪が消えるまで待ってみてください。消える前にもう一度吹かせると、
          残った輪から、また増えることがあります。
        </>,
        <>
          <b>中心の穴だけ</b>：白い筒の中だけに風を通します。外側の輪には餌が届きません。
        </>,
        <>
          灰色がかった青の線は、箱を端から端まで通り抜けている渦や、まだ小さな切れはしです。輪には数えません。
        </>,
      ]}
      figure={
        <div>
          <View3D shapes={shapes} fitKey="tori" sphere height={400} label="風の中の小さなトーラス" />
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="風">
              <button aria-pressed={!on} onClick={() => setOn((x) => !x)}>
                {on ? '風を止める' : '風を吹かせる'}
              </button>
              <button onClick={() => setPlaying((x) => !x)}>{playing ? '一時停止' : '再開'}</button>
              <button onClick={() => setSeed((x) => x + 1)}>別のざわざわから（{seed + 1}）</button>
            </div>
            <div className="room-buttons" role="group" aria-label="餌の入り方">
              <button aria-pressed={!hole} onClick={() => setHole(false)}>
                全体に風
              </button>
              <button aria-pressed={hole} onClick={() => setHole(true)}>
                中心の穴だけ
              </button>
            </div>
            <label className="room-slider">
              風の強さ {wind.toFixed(2)}（音の速さ = 1）
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={wind}
                onChange={(e) => setWind(Number(e.target.value))}
              />
            </label>
          </div>
          {snap && <Count history={snap.history} />}
        </div>
      }
    >
      <table className="room-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="tori-time">
              {snap ? snap.t.toFixed(0) : 0}
            </td>
          </tr>
          <tr>
            <th>小さなトーラスの数</th>
            <td className="mono" data-testid="tori-count">
              {!snap || snap.t < 20 ? '（まだ、ざわざわ）' : gone ? '0（渦はもうない）' : rings}
            </td>
          </tr>
          <tr>
            <th>渦の長さの合計</th>
            <td className="mono">
              {snap && snap.t >= 20 ? snap.curves.reduce((a, c) => a + c.length, 0).toFixed(0) : '–'}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>超流体の法則、輪にふれながら通り抜ける暖かい風（餌）、向かい合う面をつないだ箱、
        はじめのざわざわ。
      </p>
      <p>
        <b>置いていないもの：</b>
        渦、輪、「太れ」「分かれろ」「増えろ」という規則。輪の数は、計算のあとで数えているだけで、
        計算には戻していません。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          ∂ψ/∂t = −iFψ − γ(Fψ + iW ∂ψ/∂z)、Fψ = −½∇²ψ + (|ψ|² − 1)ψ、γ = 0.2。40 × 40 × 40 の格子、4
          次のルンゲ・クッタ、刻み 0.1。箱を通る正味の流れは
          0（両端が閉じた管と同じ）。輪は、位相が一回りする線をたどって、箱の中で閉じ、長さが 18
          以上のものです。
        </p>
        <p className="muted small">
          箱が小さいので、輪どうしがすぐぶつかります。下の本番の計算は、もっと大きな箱（64 × 64 ×
          64）で、乱数を変えて行いました。
        </p>
      </More>
    </Section>
  )
}

/** the central channel (radius at which the wind is down to 60 %) */
function channel(N: number): Shape3D {
  const e: number[] = [],
    n = 28,
    at = (q: number) => [N / 2 + JET * Math.cos(q), N / 2 + JET * Math.sin(q)] as const
  for (let i = 0; i < n; i++) {
    const [x, y] = at((2 * Math.PI * i) / n),
      [u, v] = at((2 * Math.PI * (i + 1)) / n)
    e.push(x, y, 0, u, v, 0, x, y, N, u, v, N)
    if (i % 4 === 0) e.push(x, y, 0, x, y, N)
  }
  return { kind: 'segments', points: new Float32Array(e), color: '#ffffff', opacity: 0.45 }
}

/** number of rings over time; shaded while the wind blows */
function Count({ history: h }: { history: Float32Array }) {
  const n = h.length / 4
  if (n < 2) return null
  const W = 560,
    H = 130,
    from = Math.max(0, n - 400),
    t0 = h[4 * from]!,
    t1 = Math.max(h[4 * (n - 1)]!, t0 + 100)
  let top = 5
  for (let i = from; i < n; i++) top = Math.max(top, h[4 * i + 1]!)
  const x = (t: number) => 30 + ((t - t0) / (t1 - t0)) * (W - 40),
    y = (v: number) => H - 22 - (v / top) * (H - 40)
  let d = '',
    shade = ''
  for (let i = from; i < n; i++) {
    d += `${i > from ? 'L' : 'M'}${x(h[4 * i]!).toFixed(1)} ${y(h[4 * i + 1]!).toFixed(1)}`
    if (i > from && h[4 * i + 3]! > 0)
      shade += `M${x(h[4 * i - 4]!).toFixed(1)} 12H${x(h[4 * i]!).toFixed(1)}V${H - 22}H${x(h[4 * i - 4]!).toFixed(1)}Z`
  }
  return (
    <svg
      className="room-svg"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="小さなトーラスの数の移り変わり"
    >
      <path d={shade} fill="#6d8ff0" opacity={0.14} />
      <path d={d} fill="none" stroke="#c77cf0" strokeWidth={2} />
      <text x={26} y={y(top) + 4} textAnchor="end" fontSize={11} fill="currentColor">
        {top}
      </text>
      <text x={26} y={y(0) + 4} textAnchor="end" fontSize={11} fill="currentColor">
        0
      </text>
      <text x={30} y={H - 6} fontSize={11} fill="currentColor">
        輪の数（青い帯は、風が吹いている間）
      </text>
      <text x={W - 8} y={H - 6} fontSize={11} textAnchor="end" fill="currentColor">
        時刻 {h[4 * (n - 1)]!.toFixed(0)}
      </text>
    </svg>
  )
}
