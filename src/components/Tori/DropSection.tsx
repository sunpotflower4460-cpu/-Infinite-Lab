import { useEffect, useMemo, useRef, useState } from 'react'
import type { DropRequest, DropSnapshot } from '../../workers/drop.worker'
import { cube } from '../../tori/tube'
import { More, Section } from '../Golden/Sections'
import { View3D, type Shape3D } from '../Life/View3D'

const SIZES = [
  { label: '小さいしずく', amount: 400 },
  { label: '大きいしずく', amount: 700 },
] as const

/** side of the cube; the same as in the worker */
const SIDE = 48

export function DropSection() {
  const [snap, setSnap] = useState<DropSnapshot | null>(null)
  const [on, setOn] = useState(true)
  const [playing, setPlaying] = useState(true)
  const [start, setStart] = useState({ seed: 1, amount: 400 })
  const worker = useRef<Worker | null>(null)
  const wind = useRef(0.7)
  wind.current = on ? 0.7 : 0
  const send = (m: DropRequest) => worker.current?.postMessage(m)

  useEffect(() => {
    const w = new Worker(new URL('../../workers/drop.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<DropSnapshot>) => setSnap(e.data)
    setPlaying(true)
    w.postMessage({ cmd: 'start', ...start, W: wind.current } satisfies DropRequest)
    return () => w.terminate()
  }, [start])
  useEffect(() => send({ cmd: 'set', W: on ? 0.7 : 0 }), [on])
  useEffect(() => send({ cmd: 'play', on: playing }), [playing])

  const shapes = useMemo<Shape3D[]>(
    () => [
      cube(SIDE),
      ...(snap
        ? [{ kind: 'triangles' as const, points: snap.points, colors: snap.colors, color: '#ffffff' }]
        : []),
    ],
    [snap],
  )
  return (
    <Section
      id="tori-drop"
      n={1}
      title="丸いしずくは、自分でトーラスになる？（その場で計算）"
      gist={
        <>
          混ざらない 2 種類の超流体のうち、一方を<b>丸いしずく</b>
          にして置き、まわりに風を吹かせます。しばらくすると、しずくに
          <b>自分で穴があいて、トーラスになります</b>。
        </>
      }
      look={[
        <>
          色は、穴の数です。<b>だいだい = 穴なし</b>（玉の仲間）、<b>紫 = 穴が一つ</b>（トーラス）、
          <b>水色 = 穴が二つ以上</b>。<b>灰色</b>
          は、大きくなりすぎて箱のつなぎ目ごしに自分とふれたもので、トーラスには数えません。
        </>,
        <>
          はじめの 100 くらいは、つぶれていくだけに見えます。<b>時刻 110 のころ</b>に穴があきます。
        </>,
        <>
          <b>「風を止める」</b>と「もう一度」を押すと、風のないしずくがどうなるかを見くらべられます。
        </>,
      ]}
      figure={
        <div>
          <View3D shapes={shapes} fitKey="drop" sphere height={400} label="風の中のしずく" />
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="しずくの風">
              <button aria-pressed={!on} onClick={() => setOn((x) => !x)}>
                {on ? 'しずくの風を止める' : 'しずくに風を吹かせる'}
              </button>
              <button onClick={() => setPlaying((x) => !x)}>{playing ? '一時停止' : '再開'}</button>
              <button onClick={() => setStart((x) => ({ ...x, seed: x.seed + 1 }))}>
                もう一度（別の乱数）
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="しずくの大きさ">
              {SIZES.map((x) => (
                <button
                  key={x.amount}
                  aria-pressed={x.amount === start.amount}
                  onClick={() => setStart((v) => ({ ...v, amount: x.amount }))}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      }
    >
      <table className="room-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="drop-time">
              {snap ? snap.t.toFixed(0) : 0}
            </td>
          </tr>
          <tr>
            <th>かたまりの数</th>
            <td className="mono" data-testid="drop-pieces">
              {snap?.holes.length ?? '–'}
            </td>
          </tr>
          <tr>
            <th>それぞれの穴の数</th>
            <td className="mono" data-testid="drop-holes">
              {snap?.holes.map((h) => (h < 0 ? '箱ごし' : h)).join('、') ?? '–'}
            </td>
          </tr>
          <tr>
            <th>しずくの量（はじめを 100 %）</th>
            <td className="mono">{snap ? `${(100 * snap.kept).toFixed(1)} %` : '–'}</td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>2 種類の超流体の法則、風、向かい合う面をつないだ箱、小さなざわざわ、
        <b>丸いしずく一つ</b>。
      </p>
      <p>
        <b>置いていないもの：</b>穴、渦、輪、「トーラスになれ」「分かれろ」という規則。
      </p>
      <More label="穴の数え方と、この計算の限界">
        <p className="muted small">
          しずくの流体の濃さが 0.3 より大きい格子の箱を集め、「角 − 辺 + 面 −
          箱」の数（オイラー数）から穴の数を出します。玉なら 0、トーラスなら 1 です。60
          箱より小さい切れはしは数えません。
        </p>
        <p className="muted small">
          ここは 48 × 48 × 48
          の小さな箱です。あとのほうでは、しずくが箱のつなぎ目ごしに自分とふれることがあります。インクのしずくが水の中で輪になって分かれることは昔から知られていて（文献は記憶によるもので、未確認）、「しずくが輪になる」こと自体は新しい発見ではありません。
        </p>
      </More>
    </Section>
  )
}
