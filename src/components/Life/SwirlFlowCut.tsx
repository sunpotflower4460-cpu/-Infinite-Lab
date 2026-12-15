import { useEffect, useRef } from 'react'
import { cutCores, sample, type SwirlReading, type SwirlState } from '../../life/swirl'

const W = 480,
  H = 240
const TOWARD = [240, 138, 75] as const // flow round the axis coming out of the screen
const AWAY = [63, 183, 201] as const // going into it

/**
 * The whole plane through the axis, as computed: the flow in the plane (lines of constant ψ, with
 * arrows) and the flow round the axis (colour: out of the screen or into it). The right half is the
 * half-plane θ = 0, the left half θ = π, both seen from the same side.
 */
export function SwirlFlowCut({ s, reading, u0 }: { s: SwirlState; reading: SwirlReading; u0: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const cores = cutCores(s, reading)
  const rMax = Math.max(0, ...reading.rings.map((c) => c.r))
  const X = Math.max(1.8, 1.35 * rMax)
  const zc = s.o.pairing === 'single' ? (reading.rings[0]?.z ?? 0) : 0

  useEffect(() => {
    const cv = ref.current
    const c = cv?.getContext('2d')
    if (!cv || !c) return
    const toX = (px: number) => -X + (2 * X * px) / W
    const toZ = (py: number) => zc + X / 2 - (X * py) / H
    const sx = (x: number) => ((x + X) / (2 * X)) * W
    const sz = (z: number) => ((zc + X / 2 - z) / X) * H
    // colour: the flow round the axis
    const img = c.createImageData(W, H)
    for (let py = 0; py < H; py++)
      for (let px = 0; px < W; px++) {
        const x = toX(px + 0.5),
          z = toZ(py + 0.5),
          r = Math.abs(x)
        const toward = r > 1e-3 ? (-Math.sign(x) * sample(s, s.C, r, z)) / r : 0
        const a = Math.min(1, Math.abs(toward) / u0) ** 0.7
        const col = toward > 0 ? TOWARD : AWAY
        const k = 4 * (py * W + px)
        img.data[k] = 6 + a * col[0]
        img.data[k + 1] = 8 + a * col[1]
        img.data[k + 2] = 14 + a * col[2]
        img.data[k + 3] = 255
      }
    c.putImageData(img, 0, 0)
    // lines of constant ψ: the flow in the plane (marching squares)
    const NX = 160,
      NZ = 80
    const psi = new Float64Array((NX + 1) * (NZ + 1))
    let pmax = 1e-12
    for (let j = 0; j <= NZ; j++)
      for (let i = 0; i <= NX; i++) {
        const v = sample(s, s.psi, Math.abs(-X + (2 * X * i) / NX), zc + X / 2 - (X * j) / NZ)
        psi[j * (NX + 1) + i] = v
        pmax = Math.max(pmax, Math.abs(v))
      }
    c.strokeStyle = 'rgba(255,255,255,0.55)'
    c.lineWidth = 1
    c.beginPath()
    for (const f of [-0.85, -0.65, -0.45, -0.28, -0.14, -0.05, 0.05, 0.14, 0.28, 0.45, 0.65, 0.85]) {
      const L = f * pmax
      for (let j = 0; j < NZ; j++)
        for (let i = 0; i < NX; i++) {
          const v = [
            psi[j * (NX + 1) + i]!,
            psi[j * (NX + 1) + i + 1]!,
            psi[(j + 1) * (NX + 1) + i + 1]!,
            psi[(j + 1) * (NX + 1) + i]!,
          ]
          const corner = [
            [i, j],
            [i + 1, j],
            [i + 1, j + 1],
            [i, j + 1],
          ]
          const cross: [number, number][] = []
          for (let e = 0; e < 4; e++) {
            const a = v[e]! - L,
              b = v[(e + 1) % 4]! - L
            if (a * b < 0) {
              const t = a / (a - b),
                p = corner[e]!,
                q = corner[(e + 1) % 4]!
              cross.push([((p[0]! + t * (q[0]! - p[0]!)) / NX) * W, ((p[1]! + t * (q[1]! - p[1]!)) / NZ) * H])
            }
          }
          for (let k = 0; k + 1 < cross.length; k += 2) {
            c.moveTo(cross[k]![0], cross[k]![1])
            c.lineTo(cross[k + 1]![0], cross[k + 1]![1])
          }
        }
    }
    c.stroke()
    // arrows: the direction of the flow in the plane
    let umax = 1e-9
    const arrows: [number, number, number, number][] = []
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 18; i++) {
        const x = -X + (2 * X * (i + 0.5)) / 18,
          z = zc + X / 2 - (X * (j + 0.5)) / 9
        const ux = Math.sign(x) * sample(s, s.ur, Math.abs(x), z),
          uz = sample(s, s.uz, Math.abs(x), z)
        umax = Math.max(umax, Math.hypot(ux, uz))
        arrows.push([x, z, ux, uz])
      }
    c.strokeStyle = c.fillStyle = 'rgba(255,255,255,0.85)'
    for (const [x, z, ux, uz] of arrows) {
      const sp = Math.hypot(ux, uz)
      if (sp < 0.12 * umax) continue
      const len = 11 * Math.min(1, sp / (0.5 * umax)),
        dx = (ux / sp) * len,
        dy = (-uz / sp) * len
      const x0 = sx(x) - dx / 2,
        y0 = sz(z) - dy / 2,
        x1 = x0 + dx,
        y1 = y0 + dy
      c.beginPath()
      c.moveTo(x0, y0)
      c.lineTo(x1, y1)
      c.stroke()
      const ang = Math.atan2(dy, dx)
      c.beginPath()
      c.moveTo(x1, y1)
      c.lineTo(x1 - 4 * Math.cos(ang - 0.5), y1 - 4 * Math.sin(ang - 0.5))
      c.lineTo(x1 - 4 * Math.cos(ang + 0.5), y1 - 4 * Math.sin(ang + 0.5))
      c.closePath()
      c.fill()
    }
    // the axis
    c.setLineDash([4, 4])
    c.strokeStyle = 'rgba(255,255,255,0.35)'
    c.beginPath()
    c.moveTo(W / 2, 0)
    c.lineTo(W / 2, H)
    c.stroke()
    c.setLineDash([])
    c.fillStyle = 'rgba(255,255,255,0.6)'
    c.font = '12px sans-serif'
    c.fillText('軸', W / 2 + 4, 14)
    // each core: an arrowed arc for the way it turns, ⊙ / ⊗ in the middle for the swirl
    for (const k of cores) {
      const px = sx(k.x),
        py = sz(k.z),
        R = 20
      // on the canvas y points down, so anticlockwise on the screen is decreasing angle
      const ccw = k.spin > 0
      const a0 = ccw ? 0.35 : Math.PI + 0.35,
        a1 = ccw ? a0 - 1.7 * Math.PI : a0 + 1.7 * Math.PI
      c.strokeStyle = c.fillStyle = '#ffffff'
      c.lineWidth = 2.5
      c.beginPath()
      c.arc(px, py, R, a0, a1, ccw)
      c.stroke()
      const ex = px + R * Math.cos(a1),
        ey = py + R * Math.sin(a1)
      const tang = a1 + (ccw ? -Math.PI / 2 : Math.PI / 2) // direction of travel at the end
      c.beginPath()
      c.moveTo(ex + 8 * Math.cos(tang), ey + 8 * Math.sin(tang))
      c.lineTo(ex + 6 * Math.cos(tang + 2.2), ey + 6 * Math.sin(tang + 2.2))
      c.lineTo(ex + 6 * Math.cos(tang - 2.2), ey + 6 * Math.sin(tang - 2.2))
      c.closePath()
      c.fill()
      if (k.across !== 0) {
        c.lineWidth = 2
        c.strokeStyle = k.across > 0 ? 'rgb(255,190,140)' : 'rgb(150,230,240)'
        c.fillStyle = c.strokeStyle
        c.beginPath()
        c.arc(px, py, 8, 0, 2 * Math.PI)
        c.stroke()
        c.beginPath()
        if (k.across > 0) {
          c.arc(px, py, 2.5, 0, 2 * Math.PI)
          c.fill()
        } else {
          c.moveTo(px - 5.5, py - 5.5)
          c.lineTo(px + 5.5, py + 5.5)
          c.moveTo(px + 5.5, py - 5.5)
          c.lineTo(px - 5.5, py + 5.5)
          c.stroke()
        }
      }
      c.lineWidth = 1
    }
  })

  return (
    <figure className="swirl-flowcut">
      <figcaption>軸を通る断面の流れ（左半分は軸の反対側）</figcaption>
      <canvas ref={ref} width={W} height={H} data-testid="swirl-flowcut" aria-label="軸を通る断面の流れ" />
      <p className="muted small">
        白い線と矢印：断面の中の流れ（芯のまわりの回転、↺ 反時計回り・↻ 時計回り）。色：軸のまわりの回転（
        <span style={{ color: 'rgb(240,138,75)' }}>オレンジ ⊙ は手前へ</span>、
        <span style={{ color: 'rgb(63,183,201)' }}>水色 ⊗ は奥へ</span>）。
      </p>
    </figure>
  )
}

/** "↻⊗ / ↺⊙" for the cores in the cut, left to right and top to bottom. */
export function cutSenses(s: SwirlState, reading: SwirlReading): string {
  const cores = cutCores(s, reading).sort((a, b) => b.z - a.z || a.x - b.x)
  return cores
    .map((k) => (k.spin > 0 ? '↺' : '↻') + (k.across > 0 ? '⊙' : k.across < 0 ? '⊗' : ''))
    .join(' / ')
}
