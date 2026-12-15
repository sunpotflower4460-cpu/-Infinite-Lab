import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import data from '../../life/data/heartbreath.json'
import {
  STEP_WINDOW,
  TAU,
  breathPhase,
  fitStrobe,
  heartPhase,
  parseRecord,
  stepWindows,
  strobe,
  type HeartBreathRecord,
} from '../../life/heartbreath'
import { More, Section } from '../Golden/Sections'
import { Canvas } from './YinYangSection'

const GOLD = '#e6be79'
const BLUE = '#6d8ff0'
const GREY = '#8892a3'
const PATH_SECONDS = 8
const STROBE_SHOWN = 30
/** the π lever without noise, at the K that gives the same distance to its threshold 0.8896 */
const LEVER = [
  { K: 0.2, label: '0.2' },
  { K: 0.47, label: '0.47' },
  { K: 0.88, label: '0.88' },
]
const LEVER_C = 2 * Math.PI * (Math.PI - 3)

interface Source {
  id: string
  label: string
  rec: HeartBreathRecord
  whole?: { K: number; nu: number; d: number; sigma: number; frac: number }
}

const EXAMPLES: Source[] = data.examples.map((e) => ({
  id: e.id,
  label: e.label,
  rec: { beats: e.beats, breaths: e.breaths },
  whole: e.whole,
}))

export function HeartBreathSection() {
  const [own, setOwn] = useState<Source | null>(null)
  const [pick, setPick] = useState(EXAMPLES[0]!.id)
  const [error, setError] = useState<string | null>(null)
  const src = pick === 'own' && own ? own : EXAMPLES.find((e) => e.id === pick)!
  const { rec } = src
  const end = Math.min(rec.beats[rec.beats.length - 1]!, rec.breaths[rec.breaths.length - 1]!)
  const sb = useMemo(() => strobe(rec), [rec])
  const fit = useMemo(() => fitStrobe(sb.theta), [sb])
  const steps = useMemo(() => stepWindows(sb.theta), [sb])

  const [t, setT] = useState(PATH_SECONDS)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(8)
  const tRef = useRef(t)
  tRef.current = t
  useEffect(() => setT(Math.min(PATH_SECONDS, end)), [src, end])
  useEffect(() => {
    if (!playing) return
    let raf = 0,
      last = performance.now(),
      drawn = 0
    const tick = (now: number) => {
      const next = tRef.current + ((now - last) / 1000) * speed
      last = now
      tRef.current = next > end ? Math.min(PATH_SECONDS, end) : next
      if (now - drawn > 50) {
        drawn = now
        setT(tRef.current)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, end])

  // breaths up to now, and whether the latest 7 are in step
  const nNow = sb.t.findIndex((s) => s > t)
  const upTo = nNow < 0 ? sb.t.length : nNow
  const nowStep = upTo >= STEP_WINDOW ? steps[upTo - STEP_WINDOW] : undefined

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (!f) return
    const r = parseRecord(await f.text())
    if (!r.ok) {
      setError(r.error)
      return
    }
    setError(null)
    setOwn({ id: 'own', label: `読み込んだ記録（${f.name}）`, rec: r.rec })
    setPick('own')
  }

  const beatsPerBreathSd = fit.sigma / TAU
  return (
    <Section
      id="heartbreath"
      n={11}
      title="心拍と呼吸のトーラス（本物の記録で、同期レバーのどこにいるか）"
      gist={
        <>
          呼吸をゆっくり回る大きな輪、心拍を速く回る小さな輪にすると、二つのリズムはトーラスの上の一本の道になります。
          呼吸が一回りするたびに心拍の腕がどこにいるかを点で打つと（ストロボ）、点が一か所に集まる時が「揃った」時です。
          40 人の本物の記録で測ると、心臓のトーラスは<b>揃った輪でも、境目の手前でもなく</b>、
          <b>大きな揺らぎの中に弱い引き合いが隠れている</b>トーラスでした。
        </>
      }
      look={[
        <>
          <b>トーラス</b>：光る線がいまから {PATH_SECONDS}{' '}
          秒前までの道。白い輪は「呼吸の始まり」の切り口で、点はそこを通った時の心拍の腕の位置（新しいほど明るい）。
        </>,
        <>
          <b>ストロボの円</b>：その点だけを円の上に並べたもの。直近 {STEP_WINDOW}{' '}
          回の点が一か所にまとまると（矢印が長いと）「揃っている」。
        </>,
        <>
          <b>時間の帯</b>：横軸が時間、縦が心拍の腕の位置。点が横一列に並ぶ所が揃った所（薄い帯）。
        </>,
        <>
          <b>40 人の地図</b>
          ：横が「揃う境目までの近さ」、縦が「呼吸ごとの揺らぎ」。下の白い印は、揺らぎのない同期レバー（π）。
        </>,
      ]}
      figure={
        <div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="記録">
              {EXAMPLES.map((e) => (
                <button key={e.id} aria-pressed={pick === e.id} onClick={() => setPick(e.id)}>
                  {e.label}
                </button>
              ))}
              {own && (
                <button aria-pressed={pick === 'own'} onClick={() => setPick('own')}>
                  読み込んだ記録
                </button>
              )}
            </div>
            <div className="room-buttons" role="group" aria-label="再生">
              <button onClick={() => setPlaying((p) => !p)}>{playing ? '一時停止' : '再生'}</button>
              {[1, 8, 32].map((v) => (
                <button key={v} aria-pressed={speed === v} onClick={() => setSpeed(v)}>
                  ×{v}
                </button>
              ))}
            </div>
          </div>
          <label className="hb-slider">
            時刻 {t.toFixed(0)} 秒 / {end.toFixed(0)} 秒
            <input
              type="range"
              min={Math.min(PATH_SECONDS, end)}
              max={end}
              step={0.5}
              value={t}
              onChange={(e) => {
                setPlaying(false)
                setT(Number(e.target.value))
              }}
              aria-label="時刻"
            />
          </label>
          <div className="yy-dots">
            <figure>
              <Canvas
                w={300}
                h={240}
                draw={(c) => drawTorus(c, rec, sb, t)}
                deps={[t, rec]}
                testid="hb-torus"
                label="心拍と呼吸のトーラスの上の道と、呼吸の始まりでの心拍の腕の位置"
              />
              <figcaption>トーラス（大きな輪＝呼吸、小さな輪＝心拍）</figcaption>
            </figure>
            <StrobeCircle theta={sb.theta.slice(Math.max(0, upTo - STROBE_SHOWN), upTo)} inStep={nowStep} />
          </div>
          <StrobeStrip sb={sb} steps={steps} t={t} end={end} />
          <PeopleMap highlight={src.whole ? src.id : null} own={pick === 'own' ? fit : null} />
          <div className="life-controls">
            <label className="hb-file">
              自分の記録を読み込む（CSV：各行に「beat,秒」か「breath,秒」）
              <input type="file" accept=".csv,.txt,text/plain" onChange={onFile} data-testid="hb-file" />
            </label>
            {error && (
              <span className="muted small" role="alert" data-testid="hb-error">
                {error}
              </span>
            )}
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="hb-table">
        <tbody>
          <tr>
            <th>記録</th>
            <td data-testid="hb-source">
              {src.label}：拍 {rec.beats.length} 個、呼吸 {rec.breaths.length} 回、{(end / 60).toFixed(1)} 分
            </td>
          </tr>
          <tr>
            <th>いまの直近 {STEP_WINDOW} 呼吸</th>
            <td className="mono" data-testid="hb-now">
              {nowStep === undefined ? '—' : nowStep ? '揃っている' : '揃っていない'}
            </td>
          </tr>
          <tr>
            <th>1 呼吸あたりの拍数 ν</th>
            <td className="mono" data-testid="hb-nu">
              {fit.nu.toFixed(2)}
            </td>
          </tr>
          <tr>
            <th>引き合い K（ラジアン／呼吸）と 揃う境目 d</th>
            <td className="mono" data-testid="hb-k">
              {fit.degenerate
                ? `点がほぼ一か所に集まっていて K は測れない（d = ${fit.d.toFixed(2)}）`
                : `K = ${fit.K.toFixed(2)}、d = ${fit.d.toFixed(2)}、K/d = ${(fit.K / fit.d).toFixed(2)}`}
            </td>
          </tr>
          <tr>
            <th>呼吸ごとの揺らぎ σ</th>
            <td className="mono" data-testid="hb-sigma">
              {fit.sigma.toFixed(1)} ラジアン（約 {beatsPerBreathSd.toFixed(1)} 拍）、σ/K ={' '}
              {(fit.sigma / fit.K).toFixed(0)}
            </td>
          </tr>
          <tr>
            <th>揃った窓（{STEP_WINDOW} 呼吸、|平均 e^iθ| ≥ 0.8）</th>
            <td className="mono" data-testid="hb-frac">
              {(100 * fit.frac).toFixed(1)} %
            </td>
          </tr>
          {src.whole && (
            <tr>
              <th>同じ人の 2 時間全体（研究の計算）</th>
              <td className="mono" data-testid="hb-whole">
                K/d = {(src.whole.K / src.whole.d).toFixed(2)}、σ = {src.whole.sigma.toFixed(1)}、揃った窓{' '}
                {(100 * src.whole.frac).toFixed(1)} %
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>PhysioNet の Fantasia データ（40 人、映画を見ながら安静にして起きている約 2
        時間の心電図と呼吸）。見せているのは 3 人の 10 分ずつ（揃い方が一番よい 10 分、真ん中の人は 30
        分目から）。作る側が選んだもの：呼吸の始まり（呼吸の波形の位相が 0
        を越える時で、息を吸い始める瞬間そのものではない）、拍と拍の間を直線でつなぐ心拍の腕の位置、当てはめる式（1
        次の sin と cos）、揃いの物差し（{STEP_WINDOW} 呼吸で 0.8）。
      </p>
      <p>
        <b>計算から出たもの（40 人、事前登録した実験 3）：</b>引き合い K
        は他人の呼吸と組ませた対照より大きい（40 人中 26 人、p = 0.009）。でも境目までの近さ K/d は中央値
        0.53（同期レバーの π でいえば K ≈ 0.47。0.88
        のような「境目のすぐ手前」ではない）。そして呼吸ごとの揺らぎは引き合いの約 14
        倍（心拍の腕の位置が、呼吸 1 回ごとに約 1.7 拍ぶん ばらつく）。引き合いを消して同じ揺らぎで回すと、40
        人中 27 人で揃いが減りました。
      </p>
      <p>
        <b>外れたこと・起きなかったこと：</b>K/d の中央値は「0.5 未満」と予想して
        0.53（わずかに外れ）。揺らぎを白い雑音とみなす円写像では、誰がよく揃うかを再現できませんでした（順位相関
        −0.08）。揃うのは呼吸が規則正しく続く時で（これは結果を見たあとの探索）、本物の揺らぎは「規則正しい時」と「乱れる時」を行き来するためと考えられます（確かめていません）。若い人の
        K が高齢の人より大きいという予想も外れ（p = 0.07）。一人ずつの K は前半と後半で順位相関 0.26
        しかなく、当てになりません。
      </p>
      <More label="式・データ・限界">
        <p className="muted small">
          式：呼吸の始まり b_j での心拍の腕の位置 θ_j について、Δ_j = θ_(j+1) − θ_j = A + B sin θ_j + C cos
          θ_j + e_j を最小二乗で当てはめ、K = √(B² + C²)、ν = A/2π、d = 2π|ν − 最も近い整数|、σ = e
          の標準偏差。揺らぎがなければ K &gt; d で n:1 に揃う（同期レバーと同じ形）。7:2
          のような揃い方の引き合いは、この式では測れません。表の値はいま選んでいる 10
          分だけから計算したもので、2 時間全体の値（研究の計算）とは違います。
        </p>
        <p className="muted small">
          データ：PhysioNet Fantasia Database v1.0.0（doi:10.13026/C2RG61、Open Data Commons Attribution
          License v1.0）。予想と結果：docs/prereg/2026-12-15b-heart-torus-where.md と
          docs/prereg/2026-12-15-results.md。計算：research/heart_torus.py（このページの式は同じ数字を出すことをテストで確かめています）。
        </p>
        <p className="muted small">
          自分の記録：各行に「beat,12.345」または「breath,13.0」（順は逆でも、拍・呼吸でも可。時刻は秒）。拍は心電図の
          R
          波やスマートウォッチの拍の時刻、呼吸は息を吸い始めた時刻など。読み込んだ記録はこのページの中だけで計算し、どこにも送りません。
        </p>
        <p className="muted small">
          限界：起きて安静にしている人だけで、眠っている時（文献では揃う時間が増える）は見ていません。円写像に当てはめても、心臓がその式で動いているとは言えず、「この見方で測ると、ここにいる」までです。当てはめの誤差だけで
          K は 0.5 ほど出る（対照の値）ので、K の大きさそのものより、対照との差を見ます。
        </p>
      </More>
    </Section>
  )
}

/* ── figures ─────────────────────────────────────────────────────────────────────────── */

function drawTorus(
  c: CanvasRenderingContext2D,
  rec: HeartBreathRecord,
  sb: { t: number[]; theta: number[] },
  t: number,
) {
  const W = c.canvas.width,
    H = c.canvas.height,
    R = 1,
    r = 0.42,
    tilt = 1.05,
    s = Math.min(W, H) / 2 / (R + r) / 1.05
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  const P = (u: number, v: number) => {
    const x = (R + r * Math.cos(v)) * Math.cos(u),
      y = (R + r * Math.cos(v)) * Math.sin(u),
      z = r * Math.sin(v)
    const yy = y * Math.cos(tilt) - z * Math.sin(tilt),
      zz = y * Math.sin(tilt) + z * Math.cos(tilt)
    return { x: W / 2 + x * s, y: H / 2 - zz * s, d: yy }
  }
  // faint wireframe
  c.lineWidth = 1
  for (let k = 0; k < 24; k++) {
    const u = (TAU * k) / 24
    c.strokeStyle = 'rgba(136,146,163,0.18)'
    c.beginPath()
    for (let i = 0; i <= 40; i++) {
      const p = P(u, (TAU * i) / 40)
      if (i) c.lineTo(p.x, p.y)
      else c.moveTo(p.x, p.y)
    }
    c.stroke()
  }
  for (let k = 0; k < 8; k++) {
    const v = (TAU * k) / 8
    c.beginPath()
    for (let i = 0; i <= 120; i++) {
      const p = P((TAU * i) / 120, v)
      if (i) c.lineTo(p.x, p.y)
      else c.moveTo(p.x, p.y)
    }
    c.stroke()
  }
  // the cut where each breath starts (u = 0)
  c.strokeStyle = 'rgba(255,255,255,0.55)'
  c.lineWidth = 1.5
  c.beginPath()
  for (let i = 0; i <= 60; i++) {
    const p = P(0, (TAU * i) / 60)
    if (i) c.lineTo(p.x, p.y)
    else c.moveTo(p.x, p.y)
  }
  c.stroke()
  // the path of the last seconds: dim when behind
  const n = 400
  let prev: ReturnType<typeof P> | null = null
  for (let i = 0; i <= n; i++) {
    const tt = t - PATH_SECONDS + (PATH_SECONDS * i) / n
    if (tt < 0) continue
    const p = P(breathPhase(rec, tt), heartPhase(rec, tt))
    if (prev) {
      const a = (0.25 + 0.75 * (i / n)) * (p.d > 0 ? 0.45 : 1)
      c.strokeStyle = `rgba(230,190,121,${a.toFixed(3)})`
      c.lineWidth = p.d > 0 ? 1.2 : 2
      c.beginPath()
      c.moveTo(prev.x, prev.y)
      c.lineTo(p.x, p.y)
      c.stroke()
    }
    prev = p
  }
  // strobe dots on the cut
  const shown = sb.t
    .map((s, j) => [s, sb.theta[j]!] as const)
    .filter(([s]) => s <= t)
    .slice(-STROBE_SHOWN)
  shown.forEach(([, th], k) => {
    const p = P(0, th),
      a = 0.25 + (0.75 * (k + 1)) / shown.length
    c.fillStyle = `rgba(109,143,240,${a.toFixed(3)})`
    c.beginPath()
    c.arc(p.x, p.y, 3.5, 0, TAU)
    c.fill()
  })
  if (prev) {
    c.fillStyle = '#fff'
    c.beginPath()
    c.arc(prev.x, prev.y, 4, 0, TAU)
    c.fill()
  }
}

function StrobeCircle({ theta, inStep }: { theta: number[]; inStep: boolean | undefined }) {
  const W = 300,
    H = 240,
    cx = W / 2,
    cy = H / 2 - 4,
    R = 86
  const last = theta.slice(-STEP_WINDOW)
  let mx = 0,
    my = 0
  for (const th of last) {
    mx += Math.cos(th) / Math.max(1, last.length)
    my += Math.sin(th) / Math.max(1, last.length)
  }
  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label="ストロボの円"
        data-testid="hb-strobe"
      >
        <rect width={W} height={H} fill="#000" />
        <circle cx={cx} cy={cy} r={R} fill="none" stroke="#5b6577" />
        <circle cx={cx} cy={cy} r={R * 0.8} fill="none" stroke="#1c2330" strokeDasharray="3 3" />
        {theta.map((th, k) => (
          <circle
            key={k}
            cx={cx + R * Math.cos(th)}
            cy={cy - R * Math.sin(th)}
            r={k >= theta.length - STEP_WINDOW ? 5 : 3.5}
            fill={BLUE}
            opacity={0.2 + (0.8 * (k + 1)) / theta.length}
          />
        ))}
        <line
          x1={cx}
          y1={cy}
          x2={cx + R * mx}
          y2={cy - R * my}
          stroke={inStep ? GOLD : GREY}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <text x={W / 2} y={H - 8} textAnchor="middle" fontSize={11} fill={inStep ? GOLD : GREY}>
          {inStep === undefined
            ? ''
            : inStep
              ? `直近 ${STEP_WINDOW} 回：揃っている`
              : `直近 ${STEP_WINDOW} 回：揃っていない`}
        </text>
      </svg>
      <figcaption>ストロボの円（点線の内側まで矢印が届くと揃い）</figcaption>
    </figure>
  )
}

function StrobeStrip({
  sb,
  steps,
  t,
  end,
}: {
  sb: { t: number[]; theta: number[] }
  steps: boolean[]
  t: number
  end: number
}) {
  const W = 620,
    H = 150,
    L = 34,
    Rp = 8,
    T = 8,
    B = 22
  const x = (s: number) => L + ((W - L - Rp) * s) / end
  const y = (f: number) => T + (H - T - B) * (1 - f)
  return (
    <figure className="yy-plot hb-strip">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="時間とストロボの点" data-testid="hb-strip">
        {steps.map((ok, a) =>
          ok ? (
            <rect
              key={a}
              x={x(sb.t[a]!)}
              y={T}
              width={Math.max(1, x(sb.t[a + STEP_WINDOW - 1]!) - x(sb.t[a]!))}
              height={H - T - B}
              fill={GOLD}
              opacity={0.12}
            />
          ) : null,
        )}
        {[0, 0.5, 1].map((v) => (
          <text key={v} x={L - 5} y={y(v) + 4} textAnchor="end" fontSize={10} fill={GREY}>
            {v}
          </text>
        ))}
        <line x1={L} x2={W - Rp} y1={H - B} y2={H - B} stroke="#5b6577" />
        {sb.t.map((s, j) => (
          <circle
            key={j}
            cx={x(s)}
            cy={y((((sb.theta[j]! % TAU) + TAU) % TAU) / TAU)}
            r={2.2}
            fill={BLUE}
            opacity={s <= t ? 1 : 0.3}
          />
        ))}
        <line x1={x(t)} x2={x(t)} y1={T} y2={H - B} stroke="#fff" strokeWidth={1} />
        <text x={W - Rp} y={H - 6} textAnchor="end" fontSize={10} fill={GREY}>
          時間（{(end / 60).toFixed(0)} 分）→
        </text>
        <text x={L} y={H - 6} fontSize={10} fill={GREY}>
          縦：呼吸の始まりでの心拍の腕の位置（1 = 1 拍）
        </text>
      </svg>
      <figcaption>
        時間の帯（<span style={{ color: GOLD }}>■</span> 揃った {STEP_WINDOW} 呼吸）
      </figcaption>
    </figure>
  )
}

function PeopleMap({
  highlight,
  own,
}: {
  highlight: string | null
  own: { K: number; d: number; sigma: number; degenerate: boolean } | null
}) {
  const W = 620,
    H = 230,
    L = 46,
    Rp = 12,
    T = 10,
    B = 40,
    XMAX = 2.5,
    YMAX = 4
  const x = (kd: number) => L + ((W - L - Rp) * Math.min(kd, XMAX)) / XMAX
  const y = (sb: number) => T + (H - T - B) * (1 - Math.min(sb, YMAX) / YMAX)
  return (
    <figure className="yy-plot hb-strip">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="40 人の地図" data-testid="hb-map">
        <rect x={x(1)} y={T} width={x(XMAX) - x(1)} height={H - T - B} fill="#fff" opacity={0.04} />
        <line x1={x(1)} x2={x(1)} y1={T} y2={H - B} stroke="#5b6577" strokeDasharray="4 3" />
        <text x={x(1) + 4} y={T + 12} fontSize={10} fill={GREY}>
          揺らぎがなければ揃う側 →
        </text>
        {[0, 1, 2, 3].map((v) => (
          <text key={v} x={L - 6} y={y(v) + 4} textAnchor="end" fontSize={10} fill={GREY}>
            {v}
          </text>
        ))}
        {[0, 0.5, 1, 1.5, 2, 2.5].map((v) => (
          <text key={v} x={x(v)} y={H - B + 14} textAnchor="middle" fontSize={10} fill={GREY}>
            {v === 2.5 ? '2.5+' : v}
          </text>
        ))}
        <line x1={L} x2={W - Rp} y1={H - B} y2={H - B} stroke="#5b6577" />
        <text x={(L + W - Rp) / 2} y={H - 6} textAnchor="middle" fontSize={10} fill={GREY}>
          揃う境目までの近さ K/d（1 で境目）
        </text>
        <text x={8} y={T + 10} fontSize={10} fill={GREY}>
          揺らぎ（拍）
        </text>
        {LEVER.map((l) => (
          <g key={l.K}>
            <rect x={x(l.K / LEVER_C) - 4} y={y(0) - 4} width={8} height={8} fill="#fff" />
            <text x={x(l.K / LEVER_C)} y={y(0) - 8} textAnchor="middle" fontSize={9} fill="#c8d2e0">
              π の K={l.label}
            </text>
          </g>
        ))}
        {data.people.map((p) => {
          const hi = p.id === highlight
          return (
            <circle
              key={p.id}
              cx={x(p.K / p.d)}
              cy={y(p.sigma / TAU)}
              r={hi ? 6 : 4}
              fill={p.group === 'young' ? GOLD : BLUE}
              stroke={hi ? '#fff' : '#0b0f17'}
              strokeWidth={hi ? 2 : 1}
              opacity={0.9}
            />
          )
        })}
        {own && !own.degenerate && (
          <circle
            cx={x(own.K / own.d)}
            cy={y(own.sigma / TAU)}
            r={7}
            fill="none"
            stroke="#fff"
            strokeWidth={2}
            data-testid="hb-own-dot"
          />
        )}
      </svg>
      <figcaption>
        40 人の地図（<span style={{ color: GOLD }}>●</span> 21〜34 歳 <span style={{ color: BLUE }}>●</span>{' '}
        68〜85 歳、2 時間全体の値。白い四角は揺らぎのない同期レバー）
      </figcaption>
    </figure>
  )
}
