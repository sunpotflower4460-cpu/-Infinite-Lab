import { useEffect, useMemo, useState } from 'react'
import { HELICAL_REPEAT } from '../../life/dna'
import {
  CONTACT_NM,
  duplexStrands,
  energyOf,
  LP_NM,
  LT_NM,
  minGapNm,
  newCoil,
  relax,
  SEGMENT_NM,
  ZAJAC,
  type CoilState,
} from '../../life/supercoil'
import { More, Section, Tag } from '../Golden/Sections'
import { View3D, type Shape3D } from './View3D'

const STRAND_1 = '#e6be79'
const STRAND_2 = '#6d8ff0'
/** Lengths that hold a whole number of relaxed turns (Lk₀ = 60, 100, 140). */
const LENGTHS = [630, 1050, 1470]
/**
 * A fixed number of relaxation steps. "Small force" cannot be the stop rule: the starting circle
 * is itself a balance point (an unstable one, where the forces are tiny too), and near the
 * threshold a 1470 bp ring leaves it only after ~4500 steps.
 */
const MAX_STEPS = 8000
const FRAME_BUDGET_MS = 25
/** Redraw the strands at most this often while relaxing (drawing costs more than a step). */
const DRAW_EVERY_MS = 120

const isDone = (c: CoilState) => c.steps >= MAX_STEPS

const sign = (v: number, digits: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`

export function SupercoilSection() {
  const [bp, setBp] = useState(630)
  const [dLk, setDLk] = useState(-4)
  const [scale, setScale] = useState(1.5)
  const [paused, setPaused] = useState(false)
  const [s, setCoil] = useState<CoilState>(() => newCoil({ bp: 630, deltaLk: -4 }))
  const [steps, setSteps] = useState(0)
  const restart = (n: number, d: number) => {
    setBp(n)
    setDLk(d)
    setPaused(false)
    setCoil(newCoil({ bp: n, deltaLk: d }))
    setSteps(0)
  }
  const lk0 = Math.round(bp / HELICAL_REPEAT)
  const lk = lk0 + dLk
  const done = isDone(s)

  // relax a little every animation frame (the coil is updated in place; `steps` re-renders)
  useEffect(() => {
    if (paused) return
    let raf = 0
    let drawn = 0
    const frame = () => {
      const t0 = performance.now()
      while (!isDone(s) && performance.now() - t0 < FRAME_BUDGET_MS) relax(s, 4)
      if (isDone(s) || t0 - drawn > DRAW_EVERY_MS) {
        drawn = t0
        setSteps(s.steps)
      }
      if (!isDone(s)) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [s, paused])

  const shapes = useMemo<Shape3D[]>(() => {
    const { axis, strands } = duplexStrands(s, lk, scale)
    return [
      { kind: 'line', points: axis, color: '#5b6577', opacity: 0.4 },
      { kind: 'line', points: strands[0], color: STRAND_1 },
      { kind: 'line', points: strands[1], color: STRAND_2 },
    ]
    // the coil is mutated in place; `steps` marks each new shape
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, steps, lk, scale])

  const e = energyOf(s)
  const L = s.lengthNm
  // the same chain held as a flat regular polygon: all ΔLk stays twist
  const flatEnergy =
    2 * Math.PI ** 2 * (LT_NM / L) * dLk ** 2 + (LP_NM / s.b) * s.N * (1 - Math.cos((2 * Math.PI) / s.N))
  const tw = lk - s.writhe
  const gap = minGapNm(s)

  return (
    <Section
      id="supercoil"
      n={2}
      title="超らせん（ねじれが輪をよじる）"
      gist={
        <>
          1
          で「整数に合わせて閉じる」と溜まったねじれは、ねじれのままでいるとは限りません。輪の軸そのものがよじれる（
          <b>よじれ Wr</b>）と、その分だけ <b>ねじれ Tw</b> が減ります（Lk = Tw +
          Wr、絡み数は鎖を切らない限り変わらない）。曲げにくさとねじれにくさのつり合いだけを入れて、エネルギーが下がる方へ形を動かすと、輪がどうなるかを計算します。
        </>
      }
      look={[
        <>
          ΔLk（輪を閉じる前に足した・抜いた回転数）を 0 から少しずつ増やすと、±1 では平らな輪のまま、±2
          からよじれ始めます。
        </>,
        <>
          大きくすると、輪は二本がからみ合う「棒」（プレクトネーム）になります。ΔLk
          の符号を逆にすると、よじれの向きも逆になります。
        </>,
        <>
          表の「平らなままなら」と「いまのエネルギー」を比べると、よじれることでどれだけ楽になったかが分かります。
        </>,
      ]}
      figure={
        <div>
          <View3D
            shapes={shapes}
            fitKey={`${bp}-${dLk}-${done}`}
            label={`${bp} 塩基対、ΔLk ${dLk} の環状 DNA の超らせん`}
          />
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="長さ">
              {LENGTHS.map((n) => (
                <button key={n} aria-pressed={bp === n} onClick={() => restart(n, dLk)}>
                  {n} 塩基対
                </button>
              ))}
            </div>
            <label className="room-slider">
              ΔLk {sign(dLk, 0)}（σ {sign(dLk / lk0, 3)}）
              <input
                aria-label="ΔLk"
                type="range"
                min={-8}
                max={8}
                step={1}
                value={dLk}
                onChange={(ev) => restart(bp, Number(ev.target.value))}
              />
            </label>
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => restart(bp, dLk)}>円からやり直す</button>
            </div>
            <label className="room-slider">
              鎖の太さの強調 ×{scale}
              <input
                aria-label="太さの強調"
                type="range"
                min={1}
                max={3}
                step={0.5}
                value={scale}
                onChange={(ev) => setScale(Number(ev.target.value))}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="supercoil-table">
        <tbody>
          <tr>
            <th>計算</th>
            <td className="mono" data-testid="supercoil-status">
              {done ? '停止' : paused ? '一時停止中' : '計算中'}（{steps} / {MAX_STEPS} ステップ、残りの力{' '}
              {Number.isFinite(s.maxForce) ? s.maxForce.toExponential(1) : '—'}）
            </td>
          </tr>
          <tr>
            <th>絡み数 Lk = Lk₀ + ΔLk（変わらない）</th>
            <td className="mono">
              {lk0} {sign(dLk, 0)} = {lk}
            </td>
          </tr>
          <tr>
            <th>よじれ Wr（軸の形から）</th>
            <td className="mono" data-testid="supercoil-wr">
              {sign(s.writhe, 2)} 回 <Tag kind="測定" />
            </td>
          </tr>
          <tr>
            <th>ねじれ Tw = Lk − Wr（Tw₀ との差）</th>
            <td className="mono">
              {tw.toFixed(2)} 回（{sign(tw - lk0, 2)}）
            </td>
          </tr>
          <tr>
            <th>余分な回転のうち、よじれに移った割合 Wr / ΔLk</th>
            <td className="mono" data-testid="supercoil-share">
              {dLk === 0 ? '—' : `${Math.round((100 * s.writhe) / dLk)} %`}
            </td>
          </tr>
          <tr>
            <th>いまのエネルギー（曲げ ＋ ねじれ）</th>
            <td className="mono" data-testid="supercoil-energy">
              {e.bending.toFixed(1)} + {e.twist.toFixed(1)} = {(e.bending + e.twist).toFixed(1)} kT
            </td>
          </tr>
          <tr>
            <th>平らな輪のままなら（1 の式）</th>
            <td className="mono" data-testid="supercoil-flat">
              {flatEnergy.toFixed(1)} kT
            </td>
          </tr>
          <tr>
            <th>軸どうしのいちばん近い距離</th>
            <td className="mono">
              {Number.isFinite(gap) ? `${gap.toFixed(1)} nm` : '—'}（接触の太さ {CONTACT_NM} nm）
            </td>
          </tr>
          <tr>
            <th>平らな輪がよじれ始める |ΔLk|（Zajac の式 √3·Lp/Lt）</th>
            <td className="mono">
              {ZAJAC.toFixed(2)} 回 <Tag kind="文献" />
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>B 型 DNA の曲げにくさ Lp = {LP_NM} nm、ねじれにくさ Lt = {LT_NM} nm
        <Tag kind="文献" />
        、DNA が自分を通り抜けられないこと（太さ {CONTACT_NM} nm）、鎖が切れないので Lk
        が一定であること。始めの形は円に、ごく小さな決まったゆがみを足したものです。
      </p>
      <p>
        <b>計算から出たもの：</b>
        よじれるかどうか、よじれの向きと量、プレクトネームの形。形の名前や、どうよじれるかは規則に書いていません。エネルギーが下がる方へ動かしただけです。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          軸を長さ {SEGMENT_NM} nm の線分をつないだ閉じた鎖で表し、エネルギー（kT 単位）を E = (Lp/b)·Σ(1 −
          cos θ) ＋ 2π²(Lt/L)(ΔLk − Wr)² ＋ 接触 とします。Wr
          は軸の形だけから決まる量で、線分の組ごとの立体角の和（Gauss 積分、Klenin & Langowski
          2000）で計算しています。ねじれは輪全体に均等に分かれるとしています（等方的な棒）。形は FIRE
          法でエネルギーを下げる方向に動かします。二本の鎖は、計算した軸のまわりに Tw = Lk − Wr
          回だけ巻くように描いていて、鎖どうしが本当に Lk 回絡むことはテストで確かめています。
        </p>
        <p className="muted small">
          限界：熱のゆらぎを入れていない（実際の DNA は体温でたえず揺れていて、形は一つに決まらず、Wr / ΔLk
          は平均で 0.7
          前後と言われます）ので、ここに出るのは「いちばん低いエネルギーの形の一つ」です。始めのゆがみが違えば別の形に落ちることがあります。
          接触の太さは、塩の濃さで変わる実効的な太さ（約 3〜10 nm）から 6 nm を選びました。{SEGMENT_NM} nm
          の線分は、プレクトネームの先端の小さなループを細かくは表せません。配列による曲がりやすさの違い、タンパク質は入れていません。
        </p>
      </More>
    </Section>
  )
}
