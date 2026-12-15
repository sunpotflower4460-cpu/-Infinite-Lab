import { useEffect, useMemo, useRef, useState } from 'react'
import type { BoxSetup } from '../../life/box'
import type { BoxRequest, BoxSnapshot } from '../../workers/box.worker'
import { More, Section } from '../Golden/Sections'
import { isoSurface } from '../../life/iso'
import { View3D, type Shape3D } from './View3D'

const END = 100
const PLUS = [240, 138, 75] as const
const MINUS = [63, 140, 230] as const
const RIGHT = [120, 205, 120] as const
const LEFT = [196, 120, 236] as const
const L = 2 * Math.PI

type Colour = 'spin' | 'hand'

function colourOf(v: number, m: number, mode: Colour): [number, number, number] {
  const a = Math.min(1, Math.abs(v) / m) ** 0.8
  const c = mode === 'spin' ? (v > 0 ? PLUS : MINUS) : v > 0 ? RIGHT : LEFT
  return [(8 + a * c[0]) / 255, (10 + a * c[1]) / 255, (16 + a * c[2]) / 255]
}

const maxAbs = (f: Float32Array) => {
  let m = 1e-12
  for (let q = 0; q < f.length; q++) m = Math.max(m, Math.abs(f[q]!))
  return m
}

export function BoxSection() {
  const [setup, setSetup] = useState<BoxSetup>('columns')
  const [reynolds, setReynolds] = useState(100)
  const [seed, setSeed] = useState(1)
  const [colour, setColour] = useState<Colour>('spin')
  const [paused, setPaused] = useState(false)
  const [snap, setSnap] = useState<BoxSnapshot | null>(null)
  const worker = useRef<Worker | null>(null)

  useEffect(() => {
    const w = new Worker(new URL('../../workers/box.worker.ts', import.meta.url), {
      type: 'module',
    })
    w.onmessage = (e: MessageEvent<BoxSnapshot>) => setSnap(e.data)
    worker.current = w
    return () => w.terminate()
  }, [])

  const send = (m: BoxRequest) => worker.current?.postMessage(m)
  useEffect(() => {
    setPaused(false)
    send({ cmd: 'start', opts: { setup, reynolds, seed }, end: END })
  }, [setup, reynolds, seed])
  useEffect(() => send({ cmd: paused ? 'pause' : 'resume' }), [paused])

  const shapes = useMemo(() => (snap ? cloud(snap, colour) : []), [snap, colour])
  const r = snap?.reading
  const f = snap?.first
  const pct = (x: number) => `${(100 * x).toFixed(0)} %`
  const done = snap?.done ?? false

  return (
    <Section
      id="box"
      n={7}
      title="3 次元のトーラスの中の渦（立方体の面をつないだ空間）"
      gist={
        <>
          6 を 3 次元にします。立方体の向かい合う面どうしをつなぐと、3
          次元のトーラスになります（右の面から出ると左の面から戻る、上下も前後も同じ）。
          <b>ここでも、回転を全部足すと必ず 0</b>
          です。3 次元では、＋と−がもう一つ増えます。回転の向き（上から見て反時計回りか時計回りか）と、
          <b>巻きの向き</b>
          （流れが回りながら進む、そのねじの向きが右巻きか左巻きか）です。こちらは足して 0
          になる決まりがありません。
        </>
      }
      look={[
        <>
          <b>柱から</b>：6 と同じ平面の渦を、そのまま上下に伸ばした柱から始めます。3
          次元へのほんの小さな乱れ（速さの 1
          %）だけを足しています。平面のときと同じ「＋一つと−一つ」になるかを見ます。
        </>,
        <>
          <b>3 次元のランダム</b>：向きの決まりのない小さな渦を、ばらまいて始めます。
        </>,
        <>
          色は 2 通り。<b>回転の向き</b>
          ：オレンジが上から見て反時計回り、青が時計回り（6 と同じ）。<b>巻きの向き</b>
          ：緑が右巻き、紫が左巻き。立方体では、強い所（一番強い所の 3
          割より強い所）を面で囲んで描いています。
        </>,
      ]}
      figure={
        <div>
          <div className="plane-views">
            {snap && <Slice snap={snap} colour={colour} />}
            <View3D
              shapes={shapes}
              fitKey={snap ? 'box' : 'box-empty'}
              sphere
              height={300}
              label="3 次元のトーラス（立方体）の中の渦"
            />
          </div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="はじめの置き方">
              <button aria-pressed={setup === 'columns'} onClick={() => setSetup('columns')}>
                柱から（6 の続き）
              </button>
              <button aria-pressed={setup === 'random'} onClick={() => setSetup('random')}>
                3 次元のランダム
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="粘り気">
              <button aria-pressed={reynolds === 100} onClick={() => setReynolds(100)}>
                粘り気 多め（Re 100）
              </button>
              <button aria-pressed={reynolds === 400} onClick={() => setReynolds(400)}>
                粘り気 少なめ（Re 400）
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="色">
              <button aria-pressed={colour === 'spin'} onClick={() => setColour('spin')}>
                色：回転の向き
              </button>
              <button aria-pressed={colour === 'hand'} onClick={() => setColour('hand')}>
                色：巻きの向き
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => setSeed((x) => x + 1)}>別の乱数（{seed + 1}）</button>
            </div>
          </div>
          {snap && <HandPlot snap={snap} />}
        </div>
      }
    >
      <table className="room-table" data-testid="box-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="box-status">
              {snap ? snap.t.toFixed(1) : '0.0'} / {END}
              {done ? '（停止）' : paused ? '（一時停止中）' : ''}
            </td>
          </tr>
          <tr>
            <th>回転のかたまりの数（＋ / −）</th>
            <td className="mono" data-testid="box-count">
              {r ? `${r.blobsPlus} / ${r.blobsMinus}` : '–'}
            </td>
          </tr>
          <tr>
            <th>回転の合計（3 方向とも）</th>
            <td className="mono" data-testid="box-total">
              {r
                ? Math.max(...r.total.map(Math.abs)) < 1e-9
                  ? '0'
                  : Math.max(...r.total.map(Math.abs)).toExponential(1)
                : '–'}
              （閉じた空間なので必ず 0）
            </td>
          </tr>
          <tr>
            <th>エネルギーの残り</th>
            <td className="mono" data-testid="box-energy">
              {r && f ? pct(r.energy / f.energy) : '–'}
            </td>
          </tr>
          <tr>
            <th>立方体全体で一組の形（一番大きい形）の割合</th>
            <td className="mono" data-testid="box-largest">
              {r ? pct(r.largest) : '–'}
            </td>
          </tr>
          <tr>
            <th>上下に変わる流れの割合（柱なら 0）</th>
            <td className="mono" data-testid="box-3d">
              {r ? `${(100 * r.threeD).toFixed(r.threeD < 0.01 ? 2 : 0)} %` : '–'}
            </td>
          </tr>
          <tr>
            <th>右巻きの割合（右と左が半々なら 50 %）</th>
            <td className="mono" data-testid="box-right">
              {r ? pct(r.rightShare) : '–'}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>3 次元の粘り気のある流体の法則（ナビエ・ストークス方程式）、立方体の面をつないだ 3
        次元のトーラス、はじめの流れ（平面の渦の柱＋小さな乱れ、または向きの決まりのないランダムな渦）。
      </p>
      <p>
        <b>計算から出たもの：</b>
        平面のときの「＋一つと−一つ」が 3
        次元でも残るか、どれだけのエネルギーが残るか、右巻きと左巻きのつり合いがどうなるか。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          ∂u/∂t = u × ω − ∇(p + |u|²/2) + ν∇²u、∇·u = 0、ω = ∇ × u。立方体 2π × 2π × 2π を 32 × 32 × 32
          のフーリエ級数で表し、粘り気は厳密に、残りは 4
          次のルンゲ・クッタで進めます（計算は別のスレッドで動きます）。はじめの速さの二乗平均を 1、ν =
          1/Re。巻きの向きは u·ω の符号、右巻きの割合は u·ω の正の部分の大きさ ÷ |u·ω| の合計です。
        </p>
        <p className="muted small">
          このページの外で、同じ計算を時刻 150 まで、乱数を変えて回した結果（右巻きの割合）：柱から・Re 100
          では、乱数 1 が 97 %（ほぼ右巻きだけ）、乱数 2 が 32 %、乱数 3 が 39
          %（こちらは平面の＋一つと−一つがほぼそのまま残り、上下に変わる流れは 5 %）。3 次元のランダム・Re 100
          では 18 %・0 %・7 %、Re 400 では 67 %（乱数 1 は時刻 60 まで）・84 %・62
          %。どちらに傾くかは乱数で変わり、半々にとどまる決まりはありません。
        </p>
        <p className="muted small">
          はじめの乱れを 0 にすると、柱は柱のまま（上下に変わる流れは 0、右巻きと左巻きはちょうど半々）で、6
          と同じになります。3 次元の乱れが育つのは、乱れを入れたときだけです。
        </p>
        <p className="muted small">
          限界：格子が粗いので（2 次元の 128 × 128 に対して 32 × 32 ×
          32）、粘り気をかなり多くしています。本当の 3
          次元の乱れ（もっと粘り気の少ない流れ）は、この格子では計算できません。Re 400 は 64 × 64 × 64
          の格子と比べて、エネルギーが 1 割あまり違います（3 次元のランダム、時刻 5 で 34 % と 29
          %）。右巻き・左巻きのどちらに傾くかは、乱数によって変わります。
        </p>
      </More>
    </Section>
  )
}

/** a horizontal cut through the middle of the cube, seen from above, like 6's square */
function Slice({ snap, colour }: { snap: BoxSnapshot; colour: Colour }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const c = cv?.getContext('2d')
    if (!cv || !c) return
    const N = snap.N,
      f = colour === 'spin' ? snap.wz : snap.hel,
      m = maxAbs(f),
      k = N / 2
    // draw the N × N cut small, then let the canvas smooth it up to size
    const small = document.createElement('canvas')
    small.width = small.height = N
    const sc = small.getContext('2d')
    if (!sc) return
    const img = sc.createImageData(N, N)
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [rr, gg, bb] = colourOf(f[(k * N + j) * N + i]!, m, colour)
        const p = 4 * ((N - 1 - j) * N + i)
        img.data[p] = rr * 255
        img.data[p + 1] = gg * 255
        img.data[p + 2] = bb * 255
        img.data[p + 3] = 255
      }
    sc.putImageData(img, 0, 0)
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    c.drawImage(small, 0, 0, cv.width, cv.height)
    c.setLineDash([6, 5])
    c.strokeStyle = 'rgba(255,255,255,0.35)'
    c.strokeRect(1, 1, cv.width - 2, cv.height - 2)
    c.setLineDash([])
  }, [snap, colour])
  return (
    <figure className="plane-flat">
      <figcaption>真ん中の高さの断面（上から見る）</figcaption>
      <canvas
        ref={ref}
        width={256}
        height={256}
        data-testid="box-slice"
        aria-label="立方体の真ん中の高さの断面"
      />
    </figure>
  )
}

/** the cube's edges, and surfaces round where the shown quantity is strong, of each sign */
function cloud(snap: BoxSnapshot, colour: Colour): Shape3D[] {
  const N = snap.N,
    f = colour === 'spin' ? snap.wz : snap.hel,
    m = maxAbs(f),
    light = [0.38, -0.55, 0.74] as const
  const pts: number[] = [],
    cols: number[] = []
  for (const sign of [1, -1]) {
    const g = sign > 0 ? f : f.map((v) => -v)
    const { positions, normals } = isoSurface(g, N, 0.3 * m, L, [-Math.PI, -Math.PI, -Math.PI])
    const c = colour === 'spin' ? (sign > 0 ? PLUS : MINUS) : sign > 0 ? RIGHT : LEFT
    for (let v = 0; v < positions.length; v += 3) {
      const shade =
        0.3 + 0.7 * Math.abs(normals[v]! * light[0] + normals[v + 1]! * light[1] + normals[v + 2]! * light[2])
      pts.push(positions[v]!, positions[v + 1]!, positions[v + 2]!)
      cols.push((shade * c[0]) / 255, (shade * c[1]) / 255, (shade * c[2]) / 255)
    }
  }
  const e: number[] = []
  const a = Math.PI
  for (const [x, y] of [
    [-a, -a],
    [a, -a],
    [a, a],
    [-a, a],
  ] as const)
    e.push(x, y, -a, x, y, a)
  for (const z of [-a, a])
    for (const [p, q] of [
      [
        [-a, -a],
        [a, -a],
      ],
      [
        [a, -a],
        [a, a],
      ],
      [
        [a, a],
        [-a, a],
      ],
      [
        [-a, a],
        [-a, -a],
      ],
    ] as const)
      e.push(p[0], p[1], z, q[0], q[1], z)
  return [
    { kind: 'segments', points: new Float32Array(e), color: '#5b6577', opacity: 0.8 },
    { kind: 'triangles', points: new Float32Array(pts), colors: new Float32Array(cols), color: '#fff' },
  ]
}

/** the right-handed share over time: 50 % when right- and left-handed balance */
function HandPlot({ snap }: { snap: BoxSnapshot }) {
  const W = 480,
    H = 130,
    padL = 40,
    padR = 8,
    padT = 10,
    padB = 22
  const x = (t: number) => padL + ((W - padL - padR) * t) / snap.end
  const y = (v: number) => padT + (H - padT - padB) * (1 - v)
  const pts: string[] = []
  for (let q = 0; q < snap.history.length; q += 3)
    pts.push(`${x(snap.history[q]!).toFixed(1)},${y(snap.history[q + 1]!).toFixed(1)}`)
  return (
    <figure className="box-hand">
      <figcaption>右巻きの割合の移り変わり（50 % で右と左が半々）</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="右巻きの割合の時間変化" data-testid="box-hand">
        {[1, 0.75, 0.5, 0.25, 0].map((v) => (
          <g key={v}>
            <line
              x1={padL}
              x2={W - padR}
              y1={y(v)}
              y2={y(v)}
              stroke={v === 0.5 ? '#5b6577' : '#1c2330'}
              strokeWidth={1}
            />
            <text x={padL - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill="#8892a3">
              {100 * v} %
            </text>
          </g>
        ))}
        {[0, 25, 50, 75, 100].map((t) => (
          <text key={t} x={x(t)} y={H - 6} textAnchor="middle" fontSize={10} fill="#8892a3">
            {t}
          </text>
        ))}
        <polyline points={pts.join(' ')} fill="none" stroke="#e6be79" strokeWidth={2} />
      </svg>
    </figure>
  )
}
