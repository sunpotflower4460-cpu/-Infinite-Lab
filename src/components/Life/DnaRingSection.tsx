import { useMemo, useState } from 'react'
import {
  dnaGeometry,
  dnaRing,
  HELICAL_REPEAT,
  HELIX_RADIUS_NM,
  MINOR_GROOVE_DEG,
  RISE_NM,
  TWIST_PERSISTENCE_NM,
  type DnaClosure,
} from '../../life/dna'
import { More, Section, Tag } from '../Golden/Sections'
import { View3D, type Shape3D } from './View3D'

const STRAND_1 = '#e6be79'
const STRAND_2 = '#6d8ff0'

export function DnaRingSection() {
  const [bp, setBp] = useState(215)
  const [closure, setClosure] = useState<DnaClosure>('relaxed')
  const [scale, setScale] = useState(1)
  const ring = dnaRing(bp)
  const shapes = useMemo<Shape3D[]>(() => {
    const g = dnaGeometry(bp, closure, scale)
    return [
      { kind: 'line', points: g.axis, color: '#5b6577', opacity: 0.35 },
      { kind: 'segments', points: g.rungs, color: '#b4bfce', opacity: 0.35 },
      { kind: 'line', points: g.strands[0], color: STRAND_1 },
      { kind: 'line', points: g.strands[1], color: STRAND_2 },
      ...(closure === 'relaxed'
        ? [
            {
              kind: 'points' as const,
              points: new Float32Array([
                ...g.strands[0].slice(0, 3),
                ...g.strands[0].slice(-3),
                ...g.strands[1].slice(0, 3),
                ...g.strands[1].slice(-3),
              ]),
              color: '#ff8a65',
              size: 7,
            },
          ]
        : []),
    ]
  }, [bp, closure, scale])
  const gap = ring.seamGapDeg
  const closes = Math.abs(gap) < 1e-9

  return (
    <Section
      id="dna-ring"
      n={1}
      title="二本鎖を輪にする（環状 DNA）"
      gist={
        <>
          DNA を曲げて輪にすると、二本の鎖はトーラスの表面を巻く 2
          本の曲線になります。輪として閉じるには、二本が互いに巻きつく回数が
          <b>整数</b>でないといけません。DNA が自然に巻きたい回数（約 10.5 塩基で 1
          回転）が整数からずれると、継ぎ目が合わないか、輪全体をねじって合わせるかのどちらかになります。
        </>
      }
      look={[
        <>
          塩基数を 1 ずつ変えると、継ぎ目のずれ（オレンジの点）が開いたり閉じたりします。210 塩基（ちょうど 20
          回転）では閉じます。
        </>,
        <>
          「整数に合わせて閉じる」にすると継ぎ目は閉じますが、その代わりにねじれのエネルギーが溜まります（右の数値）。
        </>,
        <>金と青が二本の鎖、薄い線が塩基対（はしごの段）です。ドラッグで回せます。</>,
      ]}
      figure={
        <div>
          <View3D shapes={shapes} fitKey={`${bp}-${scale}`} label={`${bp} 塩基対の環状 DNA の二本鎖`} />
          <div className="life-controls">
            <label className="room-slider">
              塩基数 {bp}
              <input
                aria-label="塩基数"
                type="range"
                min={100}
                max={420}
                step={1}
                value={bp}
                onChange={(e) => setBp(Number(e.target.value))}
              />
            </label>
            <div className="room-buttons" role="group" aria-label="閉じ方">
              <button aria-pressed={closure === 'relaxed'} onClick={() => setClosure('relaxed')}>
                自然な巻き方のまま
              </button>
              <button aria-pressed={closure === 'closed'} onClick={() => setClosure('closed')}>
                整数に合わせて閉じる
              </button>
            </div>
            <label className="room-slider">
              鎖の太さの強調 ×{scale}
              <input
                aria-label="太さの強調"
                type="range"
                min={1}
                max={4}
                step={0.5}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="dna-ring-table">
        <tbody>
          <tr>
            <th>自然な巻き数 Tw₀ = 塩基数 / 10.5</th>
            <td className="mono">
              {ring.tw0.toFixed(3)} 回 <Tag kind="測定" />
            </td>
          </tr>
          <tr>
            <th>閉じるための整数（絡み数 Lk）</th>
            <td className="mono">{ring.lk} 回</td>
          </tr>
          <tr>
            <th>自然のままの継ぎ目のずれ</th>
            <td className="mono" data-testid="dna-seam">
              {closes ? '0°（ぴったり閉じる）' : `${gap.toFixed(1)}°（閉じない）`}
            </td>
          </tr>
          <tr>
            <th>閉じたときのねじれ ΔLk / 超らせん密度 σ</th>
            <td className="mono">
              {ring.deltaLk >= 0 ? '+' : ''}
              {ring.deltaLk.toFixed(3)} 回 / {ring.sigma >= 0 ? '+' : ''}
              {ring.sigma.toFixed(4)}
            </td>
          </tr>
          <tr>
            <th>閉じたときに溜まるねじれのエネルギー</th>
            <td className="mono" data-testid="dna-energy">
              {ring.twistEnergyKT.toFixed(2)} kT <Tag kind="測定" />
            </td>
          </tr>
          <tr>
            <th>閉じたときの 1 回転あたりの塩基数</th>
            <td className="mono">{ring.closedRepeat.toFixed(2)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>B 型 DNA の実測値だけです（1 回転 {HELICAL_REPEAT} 塩基、1 塩基 {RISE_NM}{' '}
        nm、二重らせんの半径 {HELIX_RADIUS_NM} nm、二本の鎖の角度の差 約 {MINOR_GROOVE_DEG}°、ねじれにくさ C ={' '}
        {TWIST_PERSISTENCE_NM} nm·kT）
        <Tag kind="文献" />
        。輪の軸は平らな円です。
      </p>
      <p>
        <b>計算から出たもの：</b>閉じるかどうか、ずれの角度、ねじれのエネルギー。二本の鎖が本当に Lk
        回絡んでいることは、ガウスの絡み数の積分で確かめています（テスト）。
      </p>
      <More label="式と、この図の限界">
        <p className="muted small">
          軸の長さ L = 塩基数 × {RISE_NM} nm、輪の半径 L/2π。鎖 1 は軸のまわりを Tw 回、鎖 2 は角度{' '}
          {MINOR_GROOVE_DEG}° ずらして同じ回数まわる（右巻き）。閉じる場合は Tw = Lk（平らな輪ではよじれ Wr =
          0 なので Lk = Tw）。エネルギーは E = (2π²C/L)·ΔLk²（ねじれを輪全体に均等に分けた場合）。kT
          は体温での熱ゆらぎ 1 つ分のエネルギーの目安（約 4.3 × 10⁻²¹ J）です。
        </p>
        <p className="muted small">
          限界：輪は平らな円のまま固定しています。実際の DNA
          は、ねじれを輪全体のよじれ（超らせん）にも逃がします。それは次の 「2
          超らせん」で、曲がりにくさとねじれにくさのつり合いから計算します。熱のゆらぎ、配列による曲がりやすさの違いは入れていません。
          200 塩基より短い輪は、実際には曲げるのに大きなエネルギーが要り、自然にはできにくいです。
        </p>
      </More>
    </Section>
  )
}
