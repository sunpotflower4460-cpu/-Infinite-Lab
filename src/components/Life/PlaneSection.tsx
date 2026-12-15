import { useEffect, useMemo, useRef, useState } from 'react'
import { L, newPlane, readPlane, stepPlane, type PlaneSetup, type PlaneState } from '../../life/plane'
import { More, Section } from '../Golden/Sections'
import { View3D, type Shape3D } from './View3D'

const FRAME_BUDGET_MS = 25
const DRAW_EVERY_MS = 200
const END: Record<PlaneSetup, number> = { pair: 40, collide: 60, many: 100 }
const PLUS = [240, 138, 75] as const
const MINUS = [63, 140, 230] as const

interface Run {
  s: PlaneState
  end: number
  gamma0: number
  energy0: number
}
const newRun = (setup: PlaneSetup, seed: number): Run => {
  const s = newPlane({ setup, seed })
  const r = readPlane(s)
  return { s, end: END[setup], gamma0: r.gammaPlus, energy0: r.energy }
}
const finished = (run: Run) => run.s.t >= run.end - 1e-9

/** colour of a vorticity value, scaled by the largest one now */
function colourOf(w: number, m: number): [number, number, number] {
  const a = Math.min(1, Math.abs(w) / m) ** 0.8
  const c = w > 0 ? PLUS : MINUS
  return [(8 + a * c[0]) / 255, (10 + a * c[1]) / 255, (16 + a * c[2]) / 255]
}

export function PlaneSection() {
  const [setup, setSetup] = useState<PlaneSetup>('many')
  const [seed, setSeed] = useState(1)
  const [run, setRun] = useState<Run>(() => newRun('many', 1))
  const [paused, setPaused] = useState(false)
  const [steps, setSteps] = useState(0)
  const restart = (k: PlaneSetup, sd: number) => {
    setSetup(k)
    setSeed(sd)
    setPaused(false)
    setRun(newRun(k, sd))
    setSteps(0)
  }

  useEffect(() => {
    if (paused) return
    let raf = 0
    let drawn = 0
    const frame = () => {
      const t0 = performance.now()
      do stepPlane(run.s)
      while (!finished(run) && performance.now() - t0 < FRAME_BUDGET_MS)
      if (finished(run) || t0 - drawn > DRAW_EVERY_MS) {
        drawn = t0
        setSteps(run.s.steps)
      }
      if (!finished(run)) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [run, paused])

  const { s } = run
  const done = finished(run)
  const r = useMemo(() => readPlane(s), [s, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const shapes = useMemo(() => donut(s), [s, steps]) // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (x: number) => `${(100 * x).toFixed(0)} %`

  return (
    <Section
      id="plane"
      n={6}
      title="トーラスの上の渦（打ち消し合うか、共存するか）"
      gist={
        <>
          「宇宙そのものがトーラスだったら」を 2
          次元で試します。正方形の右端と左端、上端と下端をつなぐと、それはトーラスです。
          <b>閉じた面の上では、渦の回転を全部足すと必ず 0</b>
          になります（＋の渦があれば、どこかに同じだけの−がある）。その上で、＋と−が打ち消し合って消えるのか、共存するのかを計算します。
          <b>たくさん</b>
          では、小さな渦を形の決まりなくばらまくだけです。
        </>
      }
      look={[
        <>
          オレンジが＋（反時計回り）、青が−（時計回り）の回転です。色の濃さはその時の一番強い所でそろえています。
        </>,
        <>
          左の正方形と、それを巻いたドーナツは同じものです。正方形の端から出た流れは反対の端から戻ります（ドーナツに巻くと面積の見え方はゆがみます）。
        </>,
        <>
          「打ち消されずに残った回転」は、＋の回転の合計がはじめの何割残っているかです。粘り気で＋が減るのは、−と接した所で打ち消し合うときだけなので、これがそのまま打ち消しの量です。
        </>,
      ]}
      figure={
        <div>
          <div className="plane-views">
            <Flat s={s} steps={steps} />
            <View3D
              shapes={shapes}
              fitKey={`plane-${setup}-${seed}`}
              height={300}
              label="トーラスに巻いた渦"
            />
          </div>
          <div className="life-controls">
            <div className="room-buttons" role="group" aria-label="はじめの置き方">
              <button aria-pressed={setup === 'many'} onClick={() => restart('many', seed)}>
                たくさん（ランダム）
              </button>
              <button aria-pressed={setup === 'pair'} onClick={() => restart('pair', seed)}>
                ＋と−の一組
              </button>
              <button aria-pressed={setup === 'collide'} onClick={() => restart('collide', seed)}>
                二組が出会う
              </button>
            </div>
            <div className="room-buttons" role="group" aria-label="計算">
              <button onClick={() => setPaused((p) => !p)} disabled={done}>
                {paused ? '再開' : '一時停止'}
              </button>
              <button onClick={() => restart(setup, seed)}>はじめから</button>
              {setup === 'many' && (
                <button onClick={() => restart('many', seed + 1)}>別の乱数（{seed + 1}）</button>
              )}
            </div>
          </div>
        </div>
      }
    >
      <table className="room-table" data-testid="plane-table">
        <tbody>
          <tr>
            <th>時刻</th>
            <td className="mono" data-testid="plane-status">
              {s.t.toFixed(1)} / {run.end}
              {done ? '（停止）' : paused ? '（一時停止中）' : ''}
            </td>
          </tr>
          <tr>
            <th>渦の数（＋ / −）</th>
            <td className="mono" data-testid="plane-count">
              {r.countPlus} / {r.countMinus}
            </td>
          </tr>
          <tr>
            <th>回転の合計（＋と−の和）</th>
            <td className="mono" data-testid="plane-total">
              {Math.abs(r.total) < 1e-9 ? '0' : r.total.toExponential(1)}（閉じた面なので必ず 0）
            </td>
          </tr>
          <tr>
            <th>打ち消されずに残った回転</th>
            <td className="mono" data-testid="plane-gamma">
              {pct(r.gammaPlus / run.gamma0)}
            </td>
          </tr>
          <tr>
            <th>エネルギーの残り</th>
            <td className="mono" data-testid="plane-energy">
              {pct(r.energy / run.energy0)}
            </td>
          </tr>
          <tr>
            <th>トーラス全体で一組の形（一番大きい形）の割合</th>
            <td className="mono" data-testid="plane-largest">
              {pct(r.largest)}
            </td>
          </tr>
          {setup === 'collide' && (
            <tr>
              <th>相手の入れ替わり</th>
              <td className="mono" data-testid="plane-exchanges">
                {s.exchanges} 回
                {s.exchangeTimes.length > 0 &&
                  `（時刻 ${s.exchangeTimes
                    .slice(-4)
                    .map((t) => t.toFixed(1))
                    .join('・')}${s.exchangeTimes.length > 4 ? ' など' : ''}）`}
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <p>
        <b>置いたもの：</b>2
        次元の粘り気のある流体の法則（ナビエ・ストークス方程式）、正方形の端をつないだトーラス、はじめの渦（一組・二組、またはランダムな小さな渦の群れ）。
      </p>
      <p>
        <b>計算から出たもの：</b>
        渦が合体・打ち消しを経てどんな形に落ち着くか、どれだけ打ち消されるか、相手の入れ替わり。
      </p>
      <More label="式と、この計算の限界">
        <p className="muted small">
          ∂ω/∂t + u·∇ω = ν∇²ω、∇²ψ = −ω、u = (∂ψ/∂y, −∂ψ/∂x)。正方形 2π × 2π を 128 × 128
          のフーリエ級数で表し、粘り気は厳密に、流れによる運びは 4
          次のルンゲ・クッタで進めます。一組の場合、格子を 256 × 256 にしても、残った回転は 0.1 %
          しか変わりません。レイノルズ数 Γ/ν = 4000。ただし 128 × 128
          では、細い筋ができる最初の数秒に「打ち消されずに残った回転」が最大 2 %
          ほど増えて見えます。本当は増えないもので、格子の粗さのせいです（256 × 256 では増えません）。
        </p>
        <p className="muted small">
          限界：これは 2 次元の流れです。3
          次元では渦が引き伸ばされて細かく砕けるので、同じ結果にはなりません。トーラスは「端をつないだ平らな正方形」で、ドーナツの曲がった面の上の流れではありません（ドーナツの図は見せ方です）。粘り気がある限り、最後に残った形もゆっくり薄れます。
        </p>
      </More>
    </Section>
  )
}

/** The square itself, with the tracked vortices marked. */
function Flat({ s, steps }: { s: PlaneState; steps: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    const c = cv?.getContext('2d')
    if (!cv || !c) return
    const N = s.N,
      S = cv.width / N
    let m = 1e-9
    for (let k = 0; k < N * N; k++) m = Math.max(m, Math.abs(s.w[k]!))
    const img = c.createImageData(cv.width, cv.height)
    for (let py = 0; py < cv.height; py++)
      for (let px = 0; px < cv.width; px++) {
        const i = Math.floor(px / S),
          j = N - 1 - Math.floor(py / S)
        const [rr, gg, bb] = colourOf(s.w[j * N + i]!, m)
        const k = 4 * (py * cv.width + px)
        img.data[k] = rr * 255
        img.data[k + 1] = gg * 255
        img.data[k + 2] = bb * 255
        img.data[k + 3] = 255
      }
    c.putImageData(img, 0, 0)
    c.lineWidth = 2
    for (const v of s.vortices) {
      c.strokeStyle = v.sign > 0 ? 'rgba(255,220,190,0.9)' : 'rgba(190,220,255,0.9)'
      c.beginPath()
      c.arc((v.x / L) * cv.width, (1 - v.y / L) * cv.height, 9, 0, 2 * Math.PI)
      c.stroke()
    }
    c.setLineDash([6, 5])
    c.strokeStyle = 'rgba(255,255,255,0.35)'
    c.strokeRect(1, 1, cv.width - 2, cv.height - 2)
    c.setLineDash([])
  }, [s, steps])
  return (
    <figure className="plane-flat">
      <figcaption>平らなトーラス（点線の端どうしがつながっている）</figcaption>
      <canvas
        ref={ref}
        width={256}
        height={256}
        data-testid="plane-flat"
        aria-label="平らなトーラスの上の渦"
      />
    </figure>
  )
}

/** The square wrapped into a donut: x round the big circle, y round the tube. */
function donut(s: PlaneState): Shape3D[] {
  const N = s.N,
    R = 2,
    a = 0.8,
    NU = N,
    NV = N / 2
  let m = 1e-9
  for (let k = 0; k < N * N; k++) m = Math.max(m, Math.abs(s.w[k]!))
  const pos = (i: number, j: number) => {
    const u = (2 * Math.PI * i) / NU,
      v = (2 * Math.PI * j) / NV
    return [(R + a * Math.cos(v)) * Math.cos(u), (R + a * Math.cos(v)) * Math.sin(u), a * Math.sin(v)]
  }
  const col = (i: number, j: number) => colourOf(s.w[((2 * j) % N) * N + (i % N)]!, m)
  const pts: number[] = [],
    cols: number[] = []
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++)
      for (const [di, dj] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        pts.push(...pos(i + di, j + dj))
        cols.push(...col(i + di, j + dj))
      }
  return [
    { kind: 'triangles', points: Float32Array.from(pts), color: '#ffffff', colors: Float32Array.from(cols) },
  ]
}
