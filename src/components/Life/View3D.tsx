import { useEffect, useRef } from 'react'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

export interface Shape3D {
  /** 'triangles': every three points are one filled triangle (use with `colors`) */
  kind: 'line' | 'segments' | 'points' | 'triangles'
  /** xyz triples */
  points: Float32Array
  color: string
  opacity?: number
  size?: number
  /** per-point colours (r, g, b in 0..1), used instead of `color` */
  colors?: Float32Array
}

/**
 * A small three.js view for the room: lines, segment pairs and points, drag to turn, wheel to
 * zoom. `fitKey` changes re-frame the camera (otherwise the user's view is kept while the
 * shapes update).
 */
export function View3D({
  shapes,
  fitKey,
  height = 360,
  label,
  up = [0, 0, 1],
  sphere = false,
}: {
  shapes: Shape3D[]
  fitKey: string
  height?: number
  label: string
  up?: [number, number, number]
  /** frame the whole bounding box (its diagonal), not just its longest side */
  sphere?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const state = useRef<{
    renderer: WebGLRenderer
    scene: Scene
    camera: PerspectiveCamera
    controls: OrbitControls
    fitted: string
  } | null>(null)

  useEffect(() => {
    const el = host.current
    if (!el) return
    let renderer: WebGLRenderer
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    } catch {
      el.textContent = 'この図には WebGL が必要です。'
      return
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
    el.appendChild(renderer.domElement)
    const scene = new Scene()
    const camera = new PerspectiveCamera(40, 1, 0.01, 1e7)
    camera.up.set(...up)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    state.current = { renderer, scene, camera, controls, fitted: '' }
    const resize = () => {
      const w = el.clientWidth || 300
      renderer.setSize(w, height)
      camera.aspect = w / height
      camera.updateProjectionMatrix()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    let raf = 0
    const loop = () => {
      controls.update()
      renderer.render(scene, camera)
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      el.innerHTML = ''
      state.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height])

  useEffect(() => {
    const s = state.current
    if (!s) return
    for (const child of [...s.scene.children]) {
      s.scene.remove(child)
      const obj = child as Line
      obj.geometry?.dispose()
      ;(obj.material as LineBasicMaterial | undefined)?.dispose()
    }
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity
    for (const sh of shapes) {
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(sh.points, 3))
      if (sh.colors) g.setAttribute('color', new BufferAttribute(sh.colors, 3))
      const vertexColors = sh.colors !== undefined
      const color = new Color(vertexColors ? '#ffffff' : sh.color)
      const transparent = sh.opacity !== undefined && sh.opacity < 1
      const obj =
        sh.kind === 'triangles'
          ? new Mesh(
              g,
              new MeshBasicMaterial({
                color,
                vertexColors,
                side: DoubleSide,
                transparent,
                opacity: sh.opacity ?? 1,
              }),
            )
          : sh.kind === 'points'
            ? new Points(
                g,
                new PointsMaterial({
                  color,
                  vertexColors,
                  size: sh.size ?? 3,
                  sizeAttenuation: false,
                  transparent,
                  opacity: sh.opacity ?? 1,
                }),
              )
            : new (sh.kind === 'line' ? Line : LineSegments)(
                g,
                new LineBasicMaterial({ color, vertexColors, transparent, opacity: sh.opacity ?? 1 }),
              )
      s.scene.add(obj)
      for (let i = 0; i < sh.points.length; i += 3) {
        const x = sh.points[i]!,
          y = sh.points[i + 1]!,
          z = sh.points[i + 2]!
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        if (z < minZ) minZ = z
        if (z > maxZ) maxZ = z
      }
    }
    if (s.fitted !== fitKey && Number.isFinite(minX)) {
      const center = new Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2)
      const radius =
        (sphere
          ? Math.hypot(maxX - minX, maxY - minY, maxZ - minZ)
          : Math.max(maxX - minX, maxY - minY, maxZ - minZ)) / 2 || 1
      // fit the narrower of the two fields of view
      const half = Math.min(
        (s.camera.fov * Math.PI) / 360,
        Math.atan(Math.tan((s.camera.fov * Math.PI) / 360) * s.camera.aspect),
      )
      const dist = (radius / Math.sin(half)) * 1.05
      const dir = new Vector3(0.55, -1, 0.75)
      if (up[1] === 1) dir.set(0.75, 0.55, 1)
      dir.normalize()
      s.camera.position.copy(center.clone().add(dir.multiplyScalar(dist)))
      s.camera.near = dist / 100
      s.camera.far = dist * 100
      s.camera.updateProjectionMatrix()
      s.controls.target.copy(center)
      s.fitted = fitKey
    }
  }, [shapes, fitKey, up, sphere])

  return <div className="life-view" ref={host} role="img" aria-label={label} style={{ height }} />
}
