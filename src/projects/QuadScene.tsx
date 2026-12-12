// The Sculta quadcopter (public/models/quad.glb) for the LLM project feature.
// Scroll progress (0..1, written by the section into `progress.current`)
// drives: the turn from the photo's view to a 3/4 view, the exploded view with
// part labels, and the reassembly. Lazy-loaded with three.js.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useEffect, useMemo, type RefObject } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { quadParts } from '../content'
import { asset } from '../lib/env'

const URL = asset('models/quad.glb')
const EXPLODE = 0.13 // metres at full explode

export type QuadSceneProps = {
  active: boolean
  progress: RefObject<number>
  labels: RefObject<(HTMLElement | null)[]>
  leaders: RefObject<(SVGPathElement | null)[]>
  onReady?: () => void
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Scroll choreography, all in progress units.
function phases(p: number) {
  return {
    turn: smooth(0.12, 0.45, p), // photo view -> 3/4 view
    explode: smooth(0.28, 0.5, p) * (1 - smooth(0.78, 0.96, p)),
    labels: smooth(0.42, 0.52, p) * (1 - smooth(0.74, 0.8, p)),
  }
}

function Model({ progress, labels, leaders, onReady }: Omit<QuadSceneProps, 'active'>) {
  const gltf = useGLTF(URL, false, true)
  const scene = useMemo(() => gltf.scene.clone(true), [gltf])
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
  const to = useMemo(() => new THREE.Vector3(1.32, 1.04, 1.36), []) // 3/4 from above, room for the exploded parts
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(0, 0.0, 0), [])
  const right = useMemo(() => new THREE.Vector3(), [])

  useFrame((state) => {
    const p = progress.current ?? 0
    const ph = phases(p)
    const t = state.clock.elapsedTime

    // Camera: from the photo's view to 3/4, with a slow orbit once assembled again.
    const orbit = smooth(0.85, 1, p) * 0.35 * Math.sin(t * 0.25)
    tmp.copy(from).lerp(to, ph.turn)
    tmp.applyAxisAngle(THREE.Object3D.DEFAULT_UP, orbit)
    camera.position.copy(tmp)
    camera.lookAt(look)

    // A gentle hover, as in the photo; while labelled, the model moves left
    // along the camera's right axis to leave room for the label column.
    camera.updateMatrixWorld()
    right.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(-0.17 * ph.labels)
    // oxlint-disable-next-line react/immutability -- per-frame three.js transforms
    right.y += Math.sin(t * 1.7) * 0.004
    // oxlint-disable-next-line react/immutability -- per-frame three.js transforms
    scene.position.copy(right)
    scene.updateMatrixWorld()

    for (const part of parts) {
      for (const n of part.nodes) n.obj.position.copy(n.base).addScaledVector(n.off, ph.explode)
    }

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
