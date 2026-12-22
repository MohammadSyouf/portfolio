// The Sculta quadcopter (public/models/quad.glb) for the LLM project feature.
// Scroll progress (0..1, written by the section into `progress.current`)
// drives: the turn from the photo's view to a 3/4 view, the exploded view with
// part labels, and the reassembly. The last part of the scroll is a hold: the
// model is whole again and can be turned by dragging, with a dot on each part
// that selects it (the selected part is lit, the rest dimmed). Lazy-loaded with
// three.js.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo, type RefObject } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { quadParts } from '../content'
import { asset } from '../lib/env'

const URL = asset('models/quad.glb')
const EXPLODE = 0.13 // metres at full explode
// Parts on the underside are seen better from a lower angle (the camera's elevation, radians, when they are picked).
const TINT = new THREE.Color('#8f223a')
const VIEW_EL: Record<string, number> = { jetson_nano: -0.34, gear_: -0.22, gps_: 0.2 }

export type QuadSceneProps = {
  active: boolean
  progress: RefObject<number>
  labels: RefObject<(HTMLElement | null)[]>
  leaders: RefObject<(SVGPathElement | null)[]>
  /** One button per part, moved over the part once the hold begins. */
  hotspots: RefObject<(HTMLElement | null)[]>
  /** Index of the selected part, or -1. Written by the page. */
  selected: RefObject<number>
  /** The "drag to turn" hint, shown during the hold until a part is picked. */
  hint: RefObject<HTMLElement | null>
  onReady?: () => void
}

/** The scroll distance is split: the choreography takes the first part, the hold the rest. */
export const CHOREO_END = 0.78

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Scroll choreography. `a` is progress scaled to the choreography part; `ui` is how far
// into the hold the page is (0 before, 1 once the model is whole and can be handled).
function phases(p: number) {
  const a = Math.min(1, p / CHOREO_END)
  return {
    turn: smooth(0.12, 0.45, a), // photo view -> 3/4 view
    explode: smooth(0.28, 0.5, a) * (1 - smooth(0.78, 0.96, a)),
    labels: smooth(0.42, 0.52, a) * (1 - smooth(0.74, 0.8, a)),
    orbit: smooth(0.85, 1, a),
    ui: smooth(CHOREO_END - 0.05, CHOREO_END, p),
  }
}

function Model({ progress, labels, leaders, hotspots, selected, hint, onReady }: Omit<QuadSceneProps, 'active'>) {
  const gltf = useGLTF(URL, false, true)
  const scene = useMemo(() => {
    const c = gltf.scene.clone(true)
    // One material per mesh, so a part can be dimmed or lit without touching the others that share a look.
    c.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone()
    })
    return c
  }, [gltf])
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)
  const root = useThree((s) => s.scene)

  // Group nodes by part; remember each node's assembled position and its
  // explode offset (the part's direction plus an outward push from the hub).
  const parts = useMemo(() => {
    return quadParts.map((part) => {
      const nodes: { obj: THREE.Object3D; base: THREE.Vector3; off: THREE.Vector3 }[] = []
      scene.traverse((o) => {
        if (o.parent === scene && o.name.startsWith(part.prefix)) {
          const base = o.position.clone()
          const radial = new THREE.Vector3(base.x, 0, base.z)
          const push = radial.lengthSq() > 1e-6 ? radial.normalize().multiplyScalar(0.55) : radial
          const off = new THREE.Vector3(...part.dir).add(push).multiplyScalar(EXPLODE)
          nodes.push({ obj: o, base, off })
        }
      })
      return { ...part, nodes }
    })
  }, [scene])

  // Reflections from a generated room (no network request).
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    // oxlint-disable-next-line react/immutability -- three.js scene state is set imperatively
    root.environment = env
    root.environmentIntensity = 0.5
    onReady?.()
    return () => {
      root.environment = null
      env.dispose()
      pmrem.dispose()
    }
  }, [gl, root, onReady])

  useEffect(
    () => () => {
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) {
          m.geometry.dispose()
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          mats.forEach((x) => x.dispose())
        }
      })
      useGLTF.clear(URL)
    },
    [scene],
  )

  const from = useMemo(() => new THREE.Vector3(-0.3, -0.12, 1.32), []) // low, near the photo's view
  const to = useMemo(() => new THREE.Vector3(0.62, 0.98, 1.72), []) // 3/4 from above, between two arms so all four read
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(0, 0.0, 0), [])
  const right = useMemo(() => new THREE.Vector3(), [])
  const sph = useMemo(() => new THREE.Spherical(), [])
  const nodePos = useMemo(() => new THREE.Vector3(), [])
  const box = useMemo(() => new THREE.Box3(), [])
  const view = useMemo(() => ({ az: 0, el: 0, tAz: 0, tEl: 0, sel: 0, last: -1, spin: 1, dim: [] as number[], dragging: false, x: 0, y: 0 }), [])

  // Drag to turn the model during the hold. Vertical scrolling still works on touch (pan-y).
  useEffect(() => {
    const el = gl.domElement
    // oxlint-disable-next-line react/immutability -- imperative three.js / DOM state, not React state
    el.style.touchAction = 'pan-y'
    const down = (e: PointerEvent) => {
      if ((progress.current ?? 0) < CHOREO_END) return
      view.dragging = true
      view.x = e.clientX
      view.y = e.clientY
      el.setPointerCapture(e.pointerId)
      el.style.cursor = 'grabbing'
    }
    const move = (e: PointerEvent) => {
      if (!view.dragging) return
      view.tAz -= (e.clientX - view.x) * 0.008
      view.tEl = Math.min(0.55, Math.max(-0.35, view.tEl + (e.clientY - view.y) * 0.005))
      view.x = e.clientX
      view.y = e.clientY
    }
    const up = (e: PointerEvent) => {
      view.dragging = false
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      el.style.cursor = (progress.current ?? 0) >= CHOREO_END ? 'grab' : ''
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.style.cursor = ''
      el.style.touchAction = ''
    }
  }, [gl, progress, view])

  useFrame((state, delta) => {
    const p = progress.current ?? 0
    const ph = phases(p)
    const t = state.clock.elapsedTime

    // Camera: from the photo's view to 3/4, with a slow orbit once assembled again. During the
    // hold the visitor's drag is added (damped); it eases back if the page is scrolled up.
    const orbit = ph.orbit * (1 - ph.ui) * 0.35 * Math.sin(t * 0.25)
    if (ph.ui < 0.01) {
      // oxlint-disable-next-line react/immutability -- imperative three.js / DOM state, not React state
      view.tAz = 0
      view.tEl = 0
    }
    view.az += (view.tAz - view.az) * 0.12
    view.el += (view.tEl - view.el) * 0.12
    tmp.copy(from).lerp(to, ph.turn)
    tmp.multiplyScalar(1 - 0.2 * ph.turn * (1 - ph.explode)) // closer once it is whole again
    tmp.applyAxisAngle(THREE.Object3D.DEFAULT_UP, orbit)
    if (Math.abs(view.az) + Math.abs(view.el) > 1e-4) {
      sph.setFromVector3(tmp)
      // oxlint-disable-next-line react/immutability -- imperative three.js / DOM state, not React state
      sph.theta += view.az
      sph.phi = Math.min(Math.PI - 0.2, Math.max(0.25, sph.phi - view.el))
      tmp.setFromSpherical(sph)
    }
    camera.position.copy(tmp)
    camera.lookAt(look)
    // oxlint-disable-next-line react/immutability -- imperative three.js / DOM state, not React state
    gl.domElement.style.cursor = view.dragging ? 'grabbing' : ph.ui > 0.9 ? 'grab' : ''

    // A gentle hover, as in the photo; while labelled, the model moves left
    // along the camera's right axis to leave room for the label column.
    camera.updateMatrixWorld()
    const sel = selected.current ?? -1
    if (sel !== view.last) {
      view.last = sel
      const el = sel >= 0 ? VIEW_EL[quadParts[sel].prefix] : undefined
      if (el !== undefined && ph.ui > 0.6) view.tEl = el
    }
    view.sel += ((sel >= 0 ? 1 : 0) - view.sel) * 0.1
    right.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(-0.14 * ph.labels - 0.1 * view.sel * ph.ui)
    // oxlint-disable-next-line react/immutability -- per-frame three.js transforms
    right.y += Math.sin(t * 1.7) * 0.004
    // oxlint-disable-next-line react/immutability -- per-frame three.js transforms
    scene.position.copy(right)
    scene.updateMatrixWorld()

    for (const part of parts) {
      for (const n of part.nodes) n.obj.position.copy(n.base).addScaledVector(n.off, ph.explode)
    }
    // The rotors turn while the drone is whole, neighbours in opposite directions, and spin
    // down as it comes apart. They also stop while the visitor inspects it.
    view.spin += ((1 - ph.explode) * (1 - ph.ui) - view.spin) * 0.06
    parts[0].nodes.forEach((n, i) => {
      // oxlint-disable-next-line react/immutability -- per-frame three.js transforms
      n.obj.rotation.y += (i === 0 || i === 3 ? 1 : -1) * view.spin * Math.min(delta, 0.05) * 26
    })

    // Labels: a column on the right, ordered by height, each with a leader line
    // to its part. For symmetric groups the anchor is the right-most node.
    const els = labels.current ?? []
    const lines = leaders.current ?? []
    const anchors = parts.map((part) => {
      let best = { x: -Infinity, y: 0 }
      for (const n of part.nodes) {
        n.obj.getWorldPosition(tmp).project(camera)
        const x = (tmp.x * 0.5 + 0.5) * size.width
        if (x > best.x) best = { x, y: (-tmp.y * 0.5 + 0.5) * size.height }
      }
      return best
    })
    const order = anchors.map((_, i) => i).sort((a, b) => anchors[a].y - anchors[b].y)
    const gap = 30
    const top = Math.max(24, size.height / 2 - (order.length * gap) / 2)
    order.forEach((i, k) => {
      const el = els[i]
      const line = lines[i]
      const a = anchors[i]
      const y = top + k * gap
      // Label widths are measured once (reading layout every frame would force reflows).
      if (el && !el.dataset.w) el.dataset.w = String(el.offsetWidth)
      const lx = size.width - Number(el?.dataset.w ?? 200) - 4
      if (el) {
        el.style.transform = `translate3d(${lx.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
        el.style.opacity = String(ph.labels)
      }
      if (line) {
        line.setAttribute('d', `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${(lx - 26).toFixed(1)} ${y.toFixed(1)}L${(lx - 6).toFixed(1)} ${y.toFixed(1)}`)
        line.style.opacity = String(ph.labels)
      }
    })

    // Hotspots: one dot on each part, at the centre of its geometry (the node nearest the camera for
    // symmetric groups), live only once the model is whole. Dots that would overlap are pushed apart.
    const hots = hotspots.current ?? []
    const live = ph.ui > 0.6
    if (ph.ui > 0.01) {
      const hx: number[] = []
      const hy: number[] = []
      parts.forEach((part) => {
        let best = Infinity
        let bx = 0
        let by = 0
        for (const n of part.nodes) {
          box.setFromObject(n.obj).getCenter(nodePos)
          const d = nodePos.distanceToSquared(camera.position)
          if (d < best) {
            best = d
            nodePos.project(camera)
            bx = (nodePos.x * 0.5 + 0.5) * size.width
            by = (-nodePos.y * 0.5 + 0.5) * size.height
          }
        }
        hx.push(bx)
        hy.push(by)
      })
      const gap = 30
      for (let it = 0; it < 8; it++) {
        for (let i = 0; i < hx.length; i++) {
          for (let j = i + 1; j < hx.length; j++) {
            let dx = hx[j] - hx[i]
            let dy = hy[j] - hy[i]
            let d = Math.hypot(dx, dy)
            if (d >= gap) continue
            if (d < 0.01) {
              dx = Math.cos(i * 2.4 + j)
              dy = Math.sin(i * 2.4 + j)
              d = 1
            }
            const push = (gap - d) / 2
            hx[i] -= (dx / d) * push
            hy[i] -= (dy / d) * push
            hx[j] += (dx / d) * push
            hy[j] += (dy / d) * push
          }
        }
      }
      parts.forEach((_, i) => {
        const el = hots[i]
        if (!el) return
        el.style.transform = `translate3d(${hx[i].toFixed(1)}px, ${hy[i].toFixed(1)}px, 0) translate(-50%, -50%)`
        el.style.opacity = String(ph.ui)
        el.style.visibility = 'visible'
        el.style.pointerEvents = live ? 'auto' : 'none'
        el.tabIndex = live ? 0 : -1
        el.dataset.on = sel === i ? 'true' : 'false'
      })
    } else {
      for (const el of hots) {
        if (!el) continue
        // oxlint-disable-next-line react/immutability -- imperative DOM state, not React state
        el.style.visibility = 'hidden'
        el.style.pointerEvents = 'none'
        el.tabIndex = -1
      }
    }
    // oxlint-disable-next-line react/immutability -- imperative DOM state, not React state
    if (hint.current) hint.current.style.opacity = String(ph.ui * (sel >= 0 ? 0 : 1))

    // Highlight: the selected part stays, the others dim. Each part's level eases to its target.
    parts.forEach((part, i) => {
      const target = sel < 0 || sel === i ? 1 : 0.2
      const cur = (view.dim[i] ?? 1) + (target - (view.dim[i] ?? 1)) * 0.15
      view.dim[i] = cur
      const lit = sel === i ? 0.18 : 0
      const tint = sel === i ? 0.42 : 0
      for (const n of part.nodes) {
        n.obj.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          for (const x of mats as THREE.MeshStandardMaterial[]) {
            // oxlint-disable-next-line react/immutability -- per-frame three.js material state
            x.opacity = cur
            const clear = cur < 0.995
            if (x.transparent !== clear) {
              // oxlint-disable-next-line react/immutability -- per-frame three.js material state
              x.transparent = clear
              // The opaque and transparent shaders differ, so the material is rebuilt when it flips.
              // oxlint-disable-next-line react/immutability -- per-frame three.js material state
              x.needsUpdate = true
            }
            // The selected part is tinted toward the site's red, so a white part still stands out on the pale page.
            const base = (x.userData.base ??= x.color.clone()) as THREE.Color
            // oxlint-disable-next-line react/immutability -- per-frame three.js material state
            x.color.copy(base).lerp(TINT, tint)
            if (x.emissive) {
              x.emissive.set('#8f223a')
              // oxlint-disable-next-line react/immutability -- per-frame three.js material state
              x.emissiveIntensity = lit
            }
          }
        })
      }
    })
  })

  return <primitive object={scene} />
}

export default function QuadScene({ active, ...rest }: QuadSceneProps) {
  return (
    <Canvas
      className="!absolute inset-0"
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 32, near: 0.01, far: 20, position: [-0.3, -0.12, 1.32] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <hemisphereLight args={['#dfe1e6', '#bab0a4', 1.4]} />
      <directionalLight position={[1.5, 2.5, 1]} intensity={2.2} />
      <directionalLight position={[-2, 0.5, -1]} intensity={0.6} color="#c9d3e2" />
      <Model {...rest} />
    </Canvas>
  )
}

useGLTF.preload(URL, false, true)
