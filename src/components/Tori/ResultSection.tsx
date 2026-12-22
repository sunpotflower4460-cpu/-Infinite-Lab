import { useState } from 'react'
import data from '../../tori/lineage.json'
import { More, Section } from '../Golden/Sections'

type Arm = keyof typeof data.arms
const ARMS: { id: Arm; label: string; colour: string; note: string }[] = [
  { id: 'wind', label: '風をずっと', colour: '#c77cf0', note: 'ざわざわから始めて、風を吹かせ続ける' },
  { id: 'stop', label: '途中で止める', colour: '#e6be79', note: '同じざわざわから。時刻 400 で風を止める' },
  { id: 'jet', label: '中心の穴だけ', colour: '#7fd1c7', note: '同じざわざわから。風は中心の筒の中だけ' },
  { id: 'twisted', label: 'ねじれた 2 本', colour: '#f08a8a', note: 'ねじれた渦を 2 本だけ置く。風をずっと' },
  {
    id: 'straight',
    label: 'まっすぐな 2 本',
    colour: '#8892a3',
    note: 'まっすぐな渦を 2 本だけ置く。風をずっと',
  },
]

export function ResultSection() {
  const [pick, setPick] = useState<Arm>('wind')
  const arm = ARMS.find((a) => a.id === pick)!
  return (
    <Section
      id="tori-result"
      n={3}
      title="どこまでできて、どこがまだか"
      gist={
        <>
          <b>生き続ける</b>は、できました。<b>分かれる</b>
          も、起きました。でも「子が育って、また自分で分かれる」という
          <b>細胞分裂のような一周は、風のある 8 本で 0 回</b>でした。
        </>
      }
      look={[
        <>
          線が 0 に落ちたら、渦が全部消えた回です。<b>風をずっと</b>の 8 本は、どれも最後まで残りました。
        </>,
        <>
          <b>まっすぐ</b>と<b>ねじれた</b>を見くらべてください。同じ 2
          本の渦でも、ねじれがあると残る回が出ます。
        </>,
      ]}
      figure={
        <div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="条件">
              {ARMS.map((a) => (
                <button key={a.id} aria-pressed={a.id === pick} onClick={() => setPick(a.id)}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          <p className="muted small">{arm.note}</p>
          <Traces arm={pick} colour={arm.colour} />
        </div>
      }
    >
      <table className="room-table">
        <thead>
          <tr>
            <th>条件（3D）</th>
            <th>最後まで渦が残った回</th>
          </tr>
        </thead>
        <tbody>
          {ARMS.map((a) => (
            <tr key={a.id}>
              <th>{a.label}</th>
              <td className="mono" data-testid={`alive-${a.id}`}>
                {data.arms[a.id].filter((r) => r.alive).length} / {data.arms[a.id].length}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>細胞とちがう所：</b>
        輪には「ちょうどよい大きさ」がありません。小さいと縮んで消え、大きいと箱いっぱいまで太ります。そのせいか、子は
        育って分かれる前に、ほとんど（93 %）がほかの渦とぶつかって混ざりました。
      </p>
      <p>
        <b>一人では分かれない：</b>輪を一つだけ置いて風を当てると、8 回とも一度も分かれませんでした。
        分かれるには、そばにほかの渦が要るようです（あとから行った探索）。
      </p>
      <More label="外れた予想と、この結果の限界">
        <p className="muted small">
          外れ 1：風を止めたら 8 本中 6 本以上で消えると予想しましたが、時刻 800 までに消えたのは 4
          本でした。残りの 4 本も短くなり続けていましたが、消えるところまでは見ていません。
        </p>
        <p className="muted small">
          外れ
          2：平面（2D）では増えないと予想しましたが、数十〜数千個ふえました。平面の渦は切れて増えられないので、
          強い風が新しい渦を湧かせたことになります。3D で輪が急に 100
          個をこえる波にも、分裂だけでなく、これが混ざっているかもしれません。
        </p>
        <p className="muted small">
          渦のもつれが流れの中で保たれること自体は、超流動ヘリウムで知られている現象です（文献は記憶によるもので、未確認）。予想は計算の前に登録し、書き換えていません。
        </p>
      </More>
    </Section>
  )
}

/** total vortex length over time, one line per run (log scale) */
function Traces({ arm, colour }: { arm: Arm; colour: string }) {
  const W = 560,
    H = 300,
    t = data.t,
    x = (v: number) => 48 + ((v - t[0]!) / (800 - t[0]!)) * (W - 60),
    y = (v: number) => H - 30 - (Math.log10(Math.max(v, 10)) - 1) * ((H - 50) / 3.7)
  return (
    <svg className="room-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="渦の長さの合計の移り変わり">
      {[10, 100, 1000, 10000].map((v) => (
        <g key={v}>
          <line x1={48} x2={W - 12} y1={y(v)} y2={y(v)} stroke="currentColor" opacity={0.15} />
          <text x={42} y={y(v) + 4} fontSize={11} textAnchor="end" fill="currentColor">
            {v === 10 ? '0' : v}
          </text>
        </g>
      ))}
      {arm === 'stop' && (
        <g>
          <line x1={x(400)} x2={x(400)} y1={14} y2={H - 30} stroke="currentColor" strokeDasharray="4 4" />
          <text x={x(400) + 6} y={24} fontSize={12} fill="currentColor">
            ここで風を止める
          </text>
        </g>
      )}
      {data.arms[arm].map((r, i) => (
        <path
          key={i}
          d={r.L.map((v, q) => `${q ? 'L' : 'M'}${x(t[q]!).toFixed(1)} ${y(v).toFixed(1)}`).join('')}
          fill="none"
          stroke={colour}
          strokeWidth={1.8}
          opacity={0.75}
        />
      ))}
      <text x={48} y={H - 8} fontSize={12} fill="currentColor">
        渦の長さの合計（10 以下は 0 の線）
      </text>
      <text x={W - 12} y={H - 8} fontSize={12} textAnchor="end" fill="currentColor">
        時刻 800
      </text>
    </svg>
  )
}
