import { useEffect, useMemo, useState } from 'react'
import data from '../../tori/lineage.json'
import { tubes } from '../../tori/tube'
import { Section } from '../Golden/Sections'
import { View3D } from '../Life/View3D'

const MOTHER = [0.5, 0.17, 0.72] as const
const CHILD = [
  [0.72, 0.24, 0.6],
  [0.85, 0.42, 0.06],
] as const
const FRAMES = data.clip.frames

export function DivideSection() {
  const [i, setI] = useState(0)
  const [playing, setPlaying] = useState(true)
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setI((x) => (x + 1) % FRAMES.length), 900)
    return () => clearInterval(id)
  }, [playing])
  const f = FRAMES[i]!
  const shapes = useMemo(
    () => [
      tubes(
        f.curves.map((c, q) => ({ points: c.p, colour: f.mother ? MOTHER : CHILD[q % 2]!, radius: 1.1 })),
      ),
    ],
    [f],
  )
  return (
    <Section
      id="tori-divide"
      n={2}
      title="一つの輪が、二つに分かれる瞬間（本番の計算の記録）"
      gist={
        <>
          ねじれてくびれた所どうしが触れると、そこで切れて、<b>一つの輪が二つの輪になります</b>。
          この二つは、分かれたあとも両方とも太り続けました。
        </>
      }
      look={[
        <>
          紫が<b>母の輪</b>。くびれが触れた次の瞬間に、桃色とだいだい色の<b>二つの子</b>になります。
        </>,
        <>つまみで時間を戻したり、図をつかんで回したりして、くびれている所を見てください。</>,
      ]}
      figure={
        <div>
          <View3D shapes={shapes} fitKey="divide" sphere height={360} label="一つの輪が二つに分かれる" />
          <div className="life-controls">
            <div className="room-buttons">
              <button onClick={() => setPlaying((x) => !x)}>{playing ? '一時停止' : '再生'}</button>
            </div>
            <label className="room-slider">
              時刻 {f.t}
              <input
                type="range"
                min={0}
                max={FRAMES.length - 1}
                value={i}
                onChange={(e) => {
                  setPlaying(false)
                  setI(Number(e.target.value))
                }}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table">
        <tbody>
          <tr>
            <th>輪の数</th>
            <td className="mono" data-testid="divide-count">
              {f.curves.length}
            </td>
          </tr>
          <tr>
            <th>輪の長さ</th>
            <td className="mono">{f.curves.map((c) => c.L.toFixed(0)).join(' と ')}</td>
          </tr>
        </tbody>
      </table>
      <p>
        「分かれろ」という命令はありません。渦の線が触れると、つなぎ変わる。それは超流体の法則から出てくることです。
      </p>
      <p>
        たくさんの分裂の中から、<b>見やすい一つを選んで</b>見せています。
      </p>
    </Section>
  )
}
