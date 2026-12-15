import { useEffect, useMemo, useRef, useState } from 'react'
import {
  adlerStep,
  beatPeriod,
  criticalPoints,
  curvatureSplit,
  randomFlow,
  seedFlow,
  seenFrom,
  type CriticalPoint,
} from '../../life/yinyang'
import { More, Section } from '../Golden/Sections'

const GOLD = [230, 190, 121] as const
const BLUE = [80, 115, 230] as const
const PLUS = [240, 138, 75] as const
const MINUS = [63, 140, 230] as const
const TAU = 2 * Math.PI
type RGB = readonly [number, number, number]

/* ── 8: what theorems force ─────────────────────────────────────────────────────────── */

export function BalanceSection() {
  const [thick, setThick] = useState(2)
  const [seed, setSeed] = useState(1)
  const N = 128
  const flow = useMemo(() => randomFlow(N, seed), [seed])
  const omega = useMemo(() => laplacianMinus(flow, N), [flow])
  const cps = useMemo(() => criticalPoints(flow, N), [flow])
  const { outer, inner } = useMemo(() => curvatureSplit(thick, 1), [thick])
  let total = 0,
    scale = 0
  for (let k = 0; k < N * N; k++) {
    total += omega[k]!
    scale += Math.abs(omega[k]!)
  }
  const centres = cps.filter((c) => c.index === 1).length,
    saddles = cps.length - centres
  const pi = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x / Math.PI).toFixed(4)}π`

  return (
    <Section
      id="balance"
      n={8}
      title="トーラスの陰陽（定理で決まっていること）"
      gist={
        <>
          トーラスでは、<b>ふくらみと反り</b>、<b>流れの中心と鞍</b>
          が必ず同じだけあり、ぴったり釣り合います。私たちの空間に置ける、ひとつながりの閉じた面の中で、こうなるのはトーラスだけです。
          <b>これは計算でたまたま出た結果ではなく、数学の定理です。</b>
          右回りと左回りの釣り合い（回転の合計
          0）も成り立ちますが、こちらはボールでも、どの閉じた面でも成り立ち、トーラスだけの性質ではありません。ここでは、太さや流れを変えても釣り合いが崩れないことを、その場で数えて確かめます。
        </>
      }
      look={[
        <>
          <b>① 形</b>
          ：外側（金）はボールのようにふくらみ、内側（青）は馬の鞍のように反っています。曲がり方の合計は、外側
          +4π・内側 −4π。太さを変えても同じです（ガウス・ボネの定理）。
        </>,
        <>
          <b>② 回転</b>：面の上の流れの回転（オレンジ＝反時計回り、青＝時計回り）を全部足すと、必ず
          0（ストークスの定理）。これはボールでも同じで、トーラスだけの性質ではありません。
        </>,
        <>
          <b>③ 中心と鞍</b>
          ：流れがぐるぐる回る「中心」（○）と、流れが行き違う「鞍」（×）は、必ず同じ数（ポアンカレ・ホップの定理）。
        </>,
      ]}
      figure={
        <div>
          <div className="yy-three">
            <figure>
              <Canvas
                w={220}
                h={190}
                draw={(c) => drawOblique(c, thick, 1, (_u, v) => (Math.cos(v) > 0 ? GOLD : BLUE))}
                deps={[thick]}
                testid="yy-shape"
                label="外側が金、内側が青のトーラス"
              />
              <figcaption>① 形（外側・内側）</figcaption>
            </figure>
            <figure>
              <Canvas
                w={190}
                h={190}
                draw={(c) => drawFlat(c, omega, N, PLUS, MINUS)}
                deps={[omega]}
                label="平らに開いたトーラスの上の流れの回転"
              />
              <figcaption>② 回転（開いたトーラス）</figcaption>
            </figure>
            <figure>
              <Canvas
                w={190}
                h={190}
                draw={(c) => {
                  drawContours(c, flow, N)
                  drawPoints(c, cps, N)
                }}
                deps={[flow, cps]}
                testid="yy-points"
                label="流れの中心と鞍"
              />
              <figcaption>③ 中心 ○ と鞍 ×</figcaption>
            </figure>
          </div>
          <div className="life-controls">
            <label className="room-slider">
              トーラスの太さ R/r = {thick.toFixed(1)}
              <input
                type="range"
                min={1}
                max={4}
                step={0.1}
                value={thick}
                onChange={(e) => setThick(Number(e.target.value))}
              />
            </label>
            <div className="room-buttons">
              <button onClick={() => setSeed((s) => s + 1)}>別の流れ（{seed + 1}）</button>
            </div>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="yy-table">
        <tbody>
          <tr>
            <th>外側の曲がり方の合計</th>
            <td className="mono" data-testid="yy-outer">
              {pi(outer)}
            </td>
          </tr>
          <tr>
            <th>内側の曲がり方の合計</th>
            <td className="mono" data-testid="yy-inner">
              {pi(inner)}
            </td>
          </tr>
          <tr>
            <th>回転の合計（反時計回り − 時計回り）</th>
            <td className="mono" data-testid="yy-rotation">
              {Math.abs(total / scale) < 1e-9 ? '0' : (total / scale).toExponential(1)}
            </td>
          </tr>
          <tr>
            <th>中心 ○ の数 / 鞍 × の数</th>
            <td className="mono" data-testid="yy-count">
              {centres} / {saddles}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>
        トーラスの形（太さはつまみ）と、波をいくつか重ねただけのランダムな流れ（固定した乱数の種から作る）。外側を金・内側を青に塗るのは、見やすくするためにこちらが選んだ塗り分けです。
      </p>
      <p>
        <b>計算から出たもの：</b>
        曲がり方の合計、回転の合計、中心と鞍の数（このページでその場で数えています）。どれも定理のとおりになります。
      </p>
      <More label="定理と、言えること・言えないこと">
        <p className="muted small">
          ①
          ガウス・ボネの定理：閉じた面の曲がり方の合計は、穴の数で決まり、形の細かいところによりません。トーラスは
          0、ボールは +4π。ボールには「反り」がありません。② ストークスの定理：閉じた面の上の回転の合計は
          0（これはボールでも同じ）。③ ポアンカレ・ホップの定理：中心の数 − 鞍の数は、トーラスでは
          0、ボールでは 2。
        </p>
        <p className="muted small">
          ① と ③ は、形の「釣り合いの数」（オイラー数）がトーラスでは 0
          であることから来ています。私たちの空間に（自分を突き抜けずに）置ける、ひとつながりの閉じた面のうち、オイラー数が
          0 なのはトーラスだけです（ボールは 2、穴が二つなら −2。自分を突き抜けてよいなら、クラインの壺も
          0。「ひとつながり」でなければ、ボールと穴二つの面を合わせても 0 になります）。②
          はオイラー数によらず、どの閉じた面でも成り立ちます。
        </p>
        <p className="muted small">
          数学の事実：私たちの空間に置ける、ひとつながりの閉じた面の中で、ふくらみと反りの合計がちょうど釣り合い、流れの中心と鞍がいつも同じ数になるのは、トーラスだけである。
        </p>
        <p className="muted small">
          呼び名：この釣り合いを「陰陽」と呼ぶのは、このページでのたとえです。定理が言うのは「反対の性質のものが必ず同じだけある」ことまでで、陰陽という考え方そのものを証明するものではありません。
        </p>
      </More>
    </Section>
  )
}

/* ── 9: the ☯ shape, its dots, and its beat ─────────────────────────────────────────── */

const GRID_COLS = [3, 2, 1.4, 1]
const GRID_ROWS: [number, string][] = [
  [1, '1 周（1:1）'],
  [-1, '1 周・逆巻き'],
  [2, '2 周（2:1）'],
  [1.5, '1.5 周（そろわない）'],
]

export function TaijiSection() {
  const [dw, setDw] = useState(1.08)
  const K = 1
  const sim = useRef({ phi: 0, t: 0, history: [] as [number, number][], slips: [] as number[] })
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    sim.current = { phi: 0, t: 0, history: [], slips: [] }
  }, [dw])
  useEffect(() => {
    let raf = 0,
      last = performance.now()
    const tick = (now: number) => {
      const s = sim.current
      const steps = Math.min(400, Math.round(((now - last) / 1000) * 3 * 200))
      last = now
      for (let k = 0; k < steps; k++) {
        const q = adlerStep(s.phi, dw, K, 1 / 200)
        s.t += 1 / 200
        if (Math.floor(q / TAU + 0.25) > Math.floor(s.phi / TAU + 0.25)) s.slips.push(s.t)
        s.phi = q
        if (k % 4 === 0) s.history.push([s.t, dw - K * Math.sin(s.phi)])
      }
      while (s.history.length && s.history[0]![0] < s.t - 40) s.history.shift()
      setFrame((f) => f + 1)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [dw])

  const s = sim.current
  const locked = Math.abs(dw) <= K
  const measured =
    s.slips.length >= 3 ? (s.slips[s.slips.length - 1]! - s.slips[1]!) / (s.slips.length - 2) : null
  const seed = useMemo(() => seedGrid(128), [])
  const seedPts = useMemo(() => criticalPoints(seed, 128), [seed])

  return (
    <Section
      id="taiji"
      n={9}
      title="☯ が出る条件、☯ の点、☯ の鼓動"
      gist={
        <>
          トーラスの面を「輪を 1 周するあいだに管を 1 周する線」で二つに塗り分け、穴がちょうど閉じる太さ（R =
          r）で真上から見ると ☯ になります。半分の中に回転があると、
          境目に沿って流れの向きが一回りしない限り、
          <b>反対の性質の点（鞍）が、定理によって必ず同じ数だけ一緒にでき</b>
          、ここで入れた一番簡単な流れでは、それは反対側の目のちょうど真下に来ます。塗り分け方・太さ・見る向き・入れた流れは、こちらが選んだものです。二つの回転がそろう（ロックする）と
          ☯ は止まり、そろう少し手前では、止まっては一瞬で回る<b>鼓動</b>になります。
        </>
      }
      look={[
        <>
          <b>条件の表</b>：横は太さ、縦は線の巻き方。☯
          になるのは金の枠の二つだけ（右巻きと、その鏡写しの左巻き）。
        </>,
        <>
          <b>☯ の点</b>：左は上から見たところ（目 ○
          は自分の半分の中心）。右は透かして見たところで、目の真下の裏側に、反対の色の半分の鞍がある。これが「陽の中の陰、陰の中の陽」の位置。
        </>,
        <>
          <b>鼓動</b>：つまみは二つの回転の速さの差（結合の強さ K = 1 に対して）。1 以下ならロックして ☯
          は止まる。1 を少し超えると、ほとんど止まっていて、ときどき一瞬で一回りする。下のグラフは ☯
          の回る速さで、とがった山が一回一回の鼓動。
        </>,
      ]}
      figure={
        <div>
          <div className="yy-grid" data-testid="yy-grid">
            <div />
            {GRID_COLS.map((R) => (
              <div key={R} className="yy-grid-h">
                {R === 1 ? 'R = r' : `R/r = ${R}`}
              </div>
            ))}
            {GRID_ROWS.map(([p, label]) => (
              <Row key={p} p={p} label={label} />
            ))}
          </div>
          <div className="yy-dots">
            <figure>
              <Canvas
                w={200}
                h={200}
                draw={(c) => drawSeedTop(c, seed, seedPts, false)}
                deps={[seed, seedPts]}
                label="上から見た ☯ と、それぞれの半分の目"
              />
              <figcaption>上から（目 ○）</figcaption>
            </figure>
            <figure>
              <Canvas
                w={200}
                h={200}
                draw={(c) => drawSeedTop(c, seed, seedPts, true)}
                deps={[seed, seedPts]}
                testid="yy-xray"
                label="透かして見た ☯：目の真下に反対の色の鞍がある"
              />
              <figcaption>透かして（裏側の鞍 ●）</figcaption>
            </figure>
          </div>
          <div className="yy-beat">
            <figure>
              <Canvas
                w={200}
                h={200}
                draw={(c) => drawTop(c, 1, 1, 1, s.phi)}
                deps={[frame]}
                testid="yy-beat"
                label="二つの回転の位相差で回る ☯"
              />
              <figcaption>{locked ? 'ロック：☯ は止まる' : '少しずれ：☯ が鼓動する'}</figcaption>
            </figure>
            <SpeedPlot history={s.history} t={s.t} dw={dw} K={K} />
          </div>
          <div className="life-controls">
            <label className="room-slider">
              二つの回転の速さの差 Δω = {dw.toFixed(2)}（結合 K = 1）
              <input
                type="range"
                min={0}
                max={2.5}
                step={0.01}
                value={dw}
                onChange={(e) => setDw(Number(e.target.value))}
              />
            </label>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="taiji-table">
        <tbody>
          <tr>
            <th>二つの回転</th>
            <td className="mono" data-testid="taiji-state">
              {locked ? 'ロック（コヒーレント）' : 'ずれる（鼓動）'}
            </td>
          </tr>
          <tr>
            <th>鼓動の間隔（このページで測定）</th>
            <td className="mono" data-testid="taiji-period">
              {locked ? '–（止まっている）' : measured ? measured.toFixed(2) : '測定中'}
            </td>
          </tr>
          <tr>
            <th>鼓動の間隔（式 2π/√(Δω² − K²)）</th>
            <td className="mono">{locked ? '–' : beatPeriod(dw, K).toFixed(2)}</td>
          </tr>
          <tr>
            <th>☯ の点の数（目 / 鞍、それぞれの半分で）</th>
            <td className="mono" data-testid="taiji-seeds">
              {[1, -1]
                .map(
                  (h) =>
                    `${seedPts.filter((c) => c.half === h && c.index === 1).length} / ${
                      seedPts.filter((c) => c.half === h && c.index === -1).length
                    }`,
                )
                .join('・')}
            </td>
          </tr>
        </tbody>
      </table>
      <p>
        <b>陰陽とコヒーレント：</b>8
        の釣り合い（反対のものが必ず同じだけある）は、二つの回転がそろっていても、ずれていても、いつも成り立ちます。☯
        の形として見えるのは、二つの回転が 1:1 でそろっている（コヒーレントな）ときだけです。
      </p>
      <p>
        <b>置いたもの（作る側が選んだもの）：</b>
        面を二色に塗り分けること、その境目を「1:1 の線」（輪を 1 周するあいだに管を 1
        周する線）にすること、太さを R =
        r（穴がちょうど閉じる）にすること、真上から見ること（点は真下から透かして見ること）、☯ の中の流れ（ψ =
        sin(v − u) + 0.35 cos
        u、それぞれの半分に一つずつ回転を入れた一番簡単なもの）、二つの回転の結合の式（dφ/dt = Δω − K sin
        φ）。条件の表は、このうち太さと線の巻き方だけを変えて並べたものです。
      </p>
      <p>
        <b>計算から出たもの：</b>
        どの条件で ☯ になるか、それぞれの半分の中心と鞍の数と位置、鼓動するかどうかと、その間隔。
      </p>
      <More label="式と、言えること・言えないこと">
        <p className="muted small">
          ☯ の二つの半分は、どちらもトーラスを一周する帯です。帯もトーラスと同じくオイラー数が 0 なので、
          <b>境目の線に沿って流れの向きが一回りしなければ</b>
          （たとえば境目がそのまま流れの筋になっているとき）、帯の中の中心と鞍は同じ数になります（ポアンカレ・ホップの定理を帯に使う）。どんな流れでも成り立つわけではなく、境目で流れが一回りすると、帯の中の数はずれます（そのときは、もう一方の帯で反対にずれます）。ここで入れた流れはこの条件を満たし、半分ごとに中心
          1・鞍 1 になります。鞍が「反対側の目の真下」に来るのは、この一番簡単な流れの場合です。
        </p>
        <p className="muted small">
          トーラスの ☯ の S は、半円二つではなくカーディオイドの半分で、本物の ☯
          とは少し違います。点は表の色としては出ず、裏側（真下）にあります。
        </p>
        <p className="muted small">
          鼓動の式は、二つの回転が引き合うときの一番簡単な式（アドラーの式）です。ロックの境目のすぐ外では、☯
          はほとんど止まっていて、ときどき一瞬で一回りします。心臓のモデルではなく、「二つの回転がそろいかけているときの形」です。
        </p>
      </More>
    </Section>
  )
}

function Row({ p, label }: { p: number; label: string }) {
  return (
    <>
      <div className="yy-grid-l">{label}</div>
      {GRID_COLS.map((R) => {
        const hit = Math.abs(p) === 1 && R === 1
        return (
          <figure key={R} className={hit ? 'yy-hit' : ''}>
            <Canvas
              w={120}
              h={120}
              draw={(c) => drawTop(c, R, 1, p, 0)}
              deps={[]}
              label={`${label}、R/r = ${R}`}
            />
            <figcaption>
              {Math.abs(p) === 1
                ? R === 1
                  ? p > 0
                    ? '☯'
                    : '☯ の鏡写し'
                  : '勾玉二つ＋穴'
                : p === 2
                  ? '勾玉 2 組'
                  : 'つなぎ目'}
            </figcaption>
          </figure>
        )
      })}
    </>
  )
}

/** the speed at which the ☯ turns, dφ/dt, over the last 40 time units */
function SpeedPlot({ history, t, dw, K }: { history: [number, number][]; t: number; dw: number; K: number }) {
  const W = 300,
    H = 200,
    padL = 34,
    padB = 22,
    padT = 10
  const top = Math.max(dw + K, 0.5)
  const x = (s: number) => padL + ((W - padL - 6) * (s - (t - 40))) / 40
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / top)
  return (
    <figure className="yy-plot">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="☯ の回る速さの時間変化" data-testid="yy-speed">
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={padL} x2={W - 6} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#5b6577' : '#1c2330'} />
            <text x={padL - 5} y={y(v) + 4} textAnchor="end" fontSize={10} fill="#8892a3">
              {v.toFixed(1)}
            </text>
          </g>
        ))}
        <text x={W - 6} y={H - 6} textAnchor="end" fontSize={10} fill="#8892a3">
          時間 →
        </text>
        <polyline
          points={history.map(([s, v]) => `${x(s).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}
          fill="none"
          stroke="#e6be79"
          strokeWidth={2}
        />
      </svg>
      <figcaption>☯ の回る速さ（山が一回の鼓動）</figcaption>
    </figure>
  )
}

/* ── drawing ────────────────────────────────────────────────────────────────────────── */

export function Canvas({
  w,
  h,
  draw,
  deps,
  label,
  testid,
}: {
  w: number
  h: number
  draw: (c: CanvasRenderingContext2D) => void
  deps: unknown[]
  label: string
  testid?: string
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (c) draw(c)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return <canvas ref={ref} width={w} height={h} aria-label={label} role="img" data-testid={testid} />
}

/** the torus seen from straight above, split by v = p·u + shift and its half-turn copy */
function drawTop(c: CanvasRenderingContext2D, R: number, r: number, p: number, shift: number) {
  const W = c.canvas.width,
    img = c.createImageData(W, W),
    s = W / 2 / (R + r) / 1.04
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const k = 4 * (y * W + x)
      img.data[k + 3] = 255
      const pt = seenFrom(R, r, (x - W / 2) / s, (W / 2 - y) / s, 'above')
      if (!pt) continue
      const col = Math.sin(pt.v - p * pt.u - shift) > 0 ? GOLD : BLUE,
        sh = 0.6 + 0.4 * Math.sin(pt.v)
      img.data[k] = col[0] * sh
      img.data[k + 1] = col[1] * sh
      img.data[k + 2] = col[2] * sh
    }
  c.putImageData(img, 0, 0)
}

/** ψ = seedFlow on an N × N grid over (u, v) */
function seedGrid(N: number): Float64Array {
  const a = new Float64Array(N * N)
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) a[j * N + i] = seedFlow((TAU * i) / N, (TAU * j) / N)
  return a
}

/** the ☯ (R = r) coloured by the seed flow's halves; its centres and saddles marked */
function drawSeedTop(c: CanvasRenderingContext2D, psi: Float64Array, cps: CriticalPoint[], xray: boolean) {
  const W = c.canvas.width,
    img = c.createImageData(W, W),
    R = 1,
    r = 1,
    s = W / 2 / (R + r) / 1.04
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const k = 4 * (y * W + x)
      img.data[k + 3] = 255
      const pt = seenFrom(R, r, (x - W / 2) / s, (W / 2 - y) / s, 'above')
      if (!pt) continue
      const col = seedFlow(pt.u, pt.v) > 0 ? GOLD : BLUE,
        sh = 0.6 + 0.4 * Math.sin(pt.v)
      img.data[k] = col[0] * sh
      img.data[k + 1] = col[1] * sh
      img.data[k + 2] = col[2] * sh
    }
  c.putImageData(img, 0, 0)
  const N = Math.round(Math.sqrt(psi.length))
  for (const cp of cps) {
    const u = (TAU * (cp.i + 0.5)) / N,
      v = (TAU * (cp.j + 0.5)) / N,
      upper = Math.sin(v) > 0
    const eye = upper && cp.index === 1,
      hidden = xray && !upper && cp.index === -1
    if (!eye && !hidden) continue
    const rho = R + r * Math.cos(v),
      px = W / 2 + rho * Math.cos(u) * s,
      py = W / 2 - rho * Math.sin(u) * s
    if (hidden) {
      // the other half's saddle, on the far side: a dot of its own colour
      const col = cp.half > 0 ? GOLD : BLUE
      c.fillStyle = `rgb(${col.join(',')})`
      c.beginPath()
      c.arc(px, py, 7, 0, TAU)
      c.fill()
      c.strokeStyle = 'rgba(255,255,255,0.8)'
      c.setLineDash([2, 2])
      c.lineWidth = 1.5
      c.stroke()
      c.setLineDash([])
    } else {
      c.strokeStyle = '#fff'
      c.lineWidth = 2
      c.beginPath()
      c.arc(px, py, 11, 0, TAU)
      c.stroke()
    }
  }
}

/** an oblique view of the torus, coloured per point */
function drawOblique(
  c: CanvasRenderingContext2D,
  R: number,
  r: number,
  colourOf: (u: number, v: number) => RGB,
) {
  const W = c.canvas.width,
    H = c.canvas.height,
    s = Math.min(W, H) / 2 / (R + r) / 1.08,
    tilt = 1.0
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  const quads: { pts: [number, number][]; d: number; col: RGB; sh: number }[] = []
  const NU = 120,
    NV = 60
  const P = (u: number, v: number): [number, number, number] => {
    const x = (R + r * Math.cos(v)) * Math.cos(u),
      y = (R + r * Math.cos(v)) * Math.sin(u),
      z = r * Math.sin(v)
    const yy = y * Math.cos(tilt) - z * Math.sin(tilt),
      zz = y * Math.sin(tilt) + z * Math.cos(tilt)
    return [W / 2 + x * s, H / 2 - zz * s, yy]
  }
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const u0 = (TAU * i) / NU,
        u1 = (TAU * (i + 1)) / NU,
        v0 = (TAU * j) / NV,
        v1 = (TAU * (j + 1)) / NV,
        um = (u0 + u1) / 2,
        vm = (v0 + v1) / 2
      const p = [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)]
      const nz = Math.cos(vm) * Math.sin(um) * Math.sin(tilt) + Math.sin(vm) * Math.cos(tilt)
      quads.push({
        pts: p.map((q) => [q[0], q[1]] as [number, number]),
        d: p.reduce((a, q) => a + q[2], 0) / 4,
        col: colourOf(um, vm),
        sh: 0.35 + 0.65 * Math.max(0, nz),
      })
    }
  quads.sort((a, b) => b.d - a.d)
  for (const q of quads) {
    c.fillStyle = `rgb(${q.col.map((x) => Math.min(255, x * q.sh) | 0).join(',')})`
    c.beginPath()
    q.pts.forEach((t, k) => (k ? c.lineTo(t[0], t[1]) : c.moveTo(t[0], t[1])))
    c.closePath()
    c.fill()
  }
}

/** −∇²ψ on the periodic grid: the rotation of the flow with stream function ψ */
function laplacianMinus(psi: Float64Array, N: number): Float64Array {
  const h = TAU / N,
    out = new Float64Array(N * N)
  const at = (i: number, j: number) => psi[((j + N) % N) * N + ((i + N) % N)]!
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++)
      out[j * N + i] = -(at(i + 1, j) + at(i - 1, j) + at(i, j + 1) + at(i, j - 1) - 4 * at(i, j)) / (h * h)
  return out
}

/** a field on the flat torus, coloured by sign */
function drawFlat(c: CanvasRenderingContext2D, f: Float64Array, N: number, pos: RGB, neg: RGB) {
  const W = c.canvas.width,
    img = c.createImageData(W, W)
  let m = 1e-12
  for (let k = 0; k < N * N; k++) m = Math.max(m, Math.abs(f[k]!))
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const v = f[(N - 1 - Math.floor((y * N) / W)) * N + Math.floor((x * N) / W)]!,
        a = Math.min(1, Math.abs(v) / m) ** 0.8,
        col = v > 0 ? pos : neg,
        k = 4 * (y * W + x)
      img.data[k] = 8 + a * col[0]
      img.data[k + 1] = 10 + a * col[1]
      img.data[k + 2] = 16 + a * col[2]
      img.data[k + 3] = 255
    }
  c.putImageData(img, 0, 0)
  c.setLineDash([5, 4])
  c.strokeStyle = 'rgba(255,255,255,0.35)'
  c.strokeRect(0.5, 0.5, W - 1, W - 1)
  c.setLineDash([])
}

/** the stream function's level lines (the flow runs along them) */
function drawContours(c: CanvasRenderingContext2D, f: Float64Array, N: number) {
  drawFlat(c, f, N, GOLD, BLUE)
  const W = c.canvas.width,
    img = c.getImageData(0, 0, W, W)
  let m = 1e-12
  for (let k = 0; k < N * N; k++) m = Math.max(m, Math.abs(f[k]!))
  const val = (x: number, y: number) =>
    f[(N - 1 - Math.floor((y * N) / W)) * N + Math.floor((x * N) / W)]! / m
  for (let y = 0; y < W - 1; y++)
    for (let x = 0; x < W - 1; x++) {
      const a = Math.floor(val(x, y) * 5),
        b = Math.floor(val(x + 1, y) * 5),
        d = Math.floor(val(x, y + 1) * 5)
      if (a !== b || a !== d) {
        const k = 4 * (y * W + x)
        img.data[k] = img.data[k + 1] = img.data[k + 2] = 170
      }
    }
  c.putImageData(img, 0, 0)
}

function drawPoints(c: CanvasRenderingContext2D, cps: CriticalPoint[], N: number) {
  const W = c.canvas.width
  c.lineWidth = 2
  c.strokeStyle = '#fff'
  for (const cp of cps) {
    const x = ((cp.i + 1) * W) / N,
      y = W - ((cp.j + 1) * W) / N
    c.beginPath()
    if (cp.index === 1) c.arc(x, y, 5, 0, TAU)
    else {
      c.moveTo(x - 4, y - 4)
      c.lineTo(x + 4, y + 4)
      c.moveTo(x + 4, y - 4)
      c.lineTo(x - 4, y + 4)
    }
    c.stroke()
  }
}
