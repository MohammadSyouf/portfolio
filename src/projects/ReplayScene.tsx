// The 3D part of the flight replay (lazy-loaded by FlightReplay.tsx). Units are metres; x is east,
// y is up, -z is north, all from the truth origin. Terrain: swissALTI3D, averaged to 40 m cells.
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Line, OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { asset } from '../lib/env'

export type Flight = {
  source: string
  duration_s: number
  denied_s: [number, number]
  truth: { t: number[]; e: number[]; n: number[]; u: number[] }
  sdk: { t: number[]; e: number[]; n: number[]; u: number[]; err: number[]; mode: number[] }
  terrain: { nx: number; ny: number; cell_m: number; x0: number; y1: number; lo: number; hi: number }
}

/** What the page controls and the scene reads every frame (no React re-render per frame). */
export type Ctl = { t: number; playing: boolean; speed: number; follow: boolean; resetView: number }

/** Linear interpolation of a series at time t. */
function at(ts: number[], vs: number[], t: number): number {
  let lo = 0
  let hi = ts.length - 1
  if (t <= ts[0]) return vs[0]
  if (t >= ts[hi]) return vs[hi]
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (ts[m] <= t) lo = m
    else hi = m
  }
  const k = (t - ts[lo]) / (ts[hi] - ts[lo] || 1)
  return vs[lo] + (vs[hi] - vs[lo]) * k
}

function useTerrain(f: Flight) {
  const [geo, setGeo] = useState<THREE.BufferGeometry | null>(null)
  useEffect(() => {
    let dead = false
    const img = new Image()
    img.onload = () => {
      if (dead) return
      const { nx, ny, cell_m, x0, y1, lo, hi } = f.terrain
      const c = document.createElement('canvas')
      c.width = nx
      c.height = ny
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0)
      const px = g.getImageData(0, 0, nx, ny).data
      const h = new Float32Array(nx * ny)
      for (let i = 0; i < nx * ny; i++) h[i] = lo + (((px[i * 4] << 8) | px[i * 4 + 1]) / 65535) * (hi - lo)
      const pos = new Float32Array(nx * ny * 3)
      const col = new Float32Array(nx * ny * 3)
      const L = new THREE.Vector3(-0.5, 0.75, -0.45).normalize()
      const low = new THREE.Color('#353a44')
      const high = new THREE.Color('#c4cad6')
      const tmp = new THREE.Color()
      const nrm = new THREE.Vector3()
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const k = j * nx + i
          pos[k * 3] = x0 + (i + 0.5) * cell_m
          pos[k * 3 + 1] = h[k]
          pos[k * 3 + 2] = -(y1 - (j + 0.5) * cell_m)
          const hx = h[j * nx + Math.min(nx - 1, i + 1)] - h[j * nx + Math.max(0, i - 1)]
          const hz = h[Math.min(ny - 1, j + 1) * nx + i] - h[Math.max(0, j - 1) * nx + i]
          // z grows southward, rows grow southward: dz/dj = +cell
          nrm.set(-hx / (2 * cell_m), 1, -hz / (2 * cell_m)).normalize()
          const shade = 0.5 + 0.8 * Math.max(0, nrm.dot(L))
          tmp.copy(low).lerp(high, Math.min(1, Math.max(0, (h[k] + 30) / 1000)))
          col[k * 3] = tmp.r * shade
          col[k * 3 + 1] = tmp.g * shade
          col[k * 3 + 2] = tmp.b * shade
        }
      }
      const idx = new Uint32Array((nx - 1) * (ny - 1) * 6)
      let q = 0
      for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const a = j * nx + i
          const b = a + 1
          const d = a + nx
          const e = d + 1
          idx[q++] = a
          idx[q++] = d
          idx[q++] = b
          idx[q++] = b
          idx[q++] = d
          idx[q++] = e
        }
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geometry.setAttribute('color', new THREE.BufferAttribute(col, 3))
      geometry.setIndex(new THREE.BufferAttribute(idx, 1))
      setGeo(geometry)
    }
    img.src = asset('replay/terrain.png')
    return () => {
      dead = true
    }
  }, [f])
  // oxlint-disable-next-line react/exhaustive-deps -- dispose the last geometry when it is replaced or the scene goes
  useEffect(() => () => geo?.dispose(), [geo])
  return geo
}

function Scene({ f, ctl, onTick }: { f: Flight; ctl: MutableRefObject<Ctl>; onTick: (t: number) => void }) {
  const terrain = useTerrain(f)
  const controls = useRef<OrbitControlsImpl>(null)
  const plane = useRef<THREE.Group>(null)
  const sdkDot = useRef<THREE.Mesh>(null)
  const ring = useRef<THREE.Mesh>(null)
  const link = useRef<THREE.BufferGeometry>(null)
  const { camera, scene } = useThree()
  const acc = useRef(0)
  const lastReset = useRef(0)

  const truthPts = useMemo(
    () => f.truth.t.map((_, i) => new THREE.Vector3(f.truth.e[i], f.truth.u[i], -f.truth.n[i])),
    [f],
  )
  const [d0, d1] = f.denied_s
  const slice = (t0: number, t1: number, src: { t: number[]; e: number[]; n: number[]; u: number[] }) => {
    const out: THREE.Vector3[] = []
    for (let i = 0; i < src.t.length; i++) if (src.t[i] >= t0 && src.t[i] <= t1) out.push(new THREE.Vector3(src.e[i], src.u[i], -src.n[i]))
    return out
  }
  const sdkSeg = useMemo(() => slice(d0 - 12, d1 + 12, f.sdk), [f, d0, d1])
  const deniedTruth = useMemo(() => slice(d0, d1, f.truth), [f, d0, d1])

  // The overview: the whole circuit from the south and above.
  const home = useMemo(() => {
    const e = f.truth.e
    const n = f.truth.n
    const cx = (Math.min(...e) + Math.max(...e)) / 2
    const cz = -(Math.min(...n) + Math.max(...n)) / 2
    return { target: new THREE.Vector3(cx, 0, cz + 1900), pos: new THREE.Vector3(cx + 1300, 7600, cz + 10500) }
  }, [f])
  useEffect(() => {
    camera.position.copy(home.pos)
    controls.current?.target.copy(home.target)
    controls.current?.update()
    // oxlint-disable-next-line react/immutability -- three.js scene state is set imperatively
    scene.fog = new THREE.Fog('#23262e', 14000, 34000)
  }, [camera, scene, home])

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1)
    const c = ctl.current
    if (c.playing) {
      // oxlint-disable-next-line react/immutability -- the page's playback ref, read and advanced every frame without re-rendering
      c.t += dt * c.speed
      if (c.t > f.duration_s) c.t = 0
    }
    const t = c.t
    const px = at(f.truth.t, f.truth.e, t)
    const py = at(f.truth.t, f.truth.u, t)
    const pz = -at(f.truth.t, f.truth.n, t)
    const sx = at(f.sdk.t, f.sdk.e, t)
    const sy = at(f.sdk.t, f.sdk.u, t)
    const sz = -at(f.sdk.t, f.sdk.n, t)
    const err = at(f.sdk.t, f.sdk.err, t)
    // Markers keep a steady size on screen at any zoom (about 1/60 of the camera distance).
    const k = Math.max(25, camera.position.distanceTo(controls.current?.target ?? home.target) / 60)
    if (plane.current) {
      plane.current.scale.setScalar(k)
      plane.current.position.set(px, py, pz)
      const x2 = at(f.truth.t, f.truth.e, t + 1)
      const z2 = -at(f.truth.t, f.truth.n, t + 1)
      plane.current.rotation.y = Math.atan2(x2 - px, z2 - pz)
    }
    if (sdkDot.current) {
      sdkDot.current.scale.setScalar(k)
      sdkDot.current.position.set(sx, sy, sz)
    }
    if (ring.current) {
      ring.current.position.set(sx, sy, sz)
      ring.current.scale.setScalar(Math.max(err, k * 0.9))
    }
    if (link.current) {
      const a = link.current.attributes.position as THREE.BufferAttribute
      a.setXYZ(0, px, py, pz)
      a.setXYZ(1, sx, sy, sz)
      a.needsUpdate = true
    }
    const oc = controls.current
    if (oc) {
      if (c.resetView !== lastReset.current) {
        lastReset.current = c.resetView
        camera.position.copy(home.pos)
        oc.target.copy(home.target)
      }
      if (c.follow) {
        const dx = (px - oc.target.x) * 0.12
        const dy = (py - oc.target.y) * 0.12
        const dz = (pz - oc.target.z) * 0.12
        oc.target.x += dx
        oc.target.y += dy
        oc.target.z += dz
        // oxlint-disable-next-line react/immutability -- imperative three.js camera state, not React state
        camera.position.x += dx
        camera.position.y += dy
        camera.position.z += dz
      }
      oc.update()
    }
    acc.current += dt
    if (acc.current > 0.08) {
      acc.current = 0
      onTick(t)
    }
  })

  return (
    <>
      <hemisphereLight args={['#c9d3e2', '#2b2e36', 1.1]} />
      {terrain && (
        <mesh geometry={terrain}>
          <meshBasicMaterial vertexColors />
        </mesh>
      )}
      {/* True path, whole flight, and its GNSS-denied stretch in red. */}
      <Line points={truthPts} color="#dfe1e6" lineWidth={1.6} />
      {deniedTruth.length > 1 && <Line points={deniedTruth} color="#d0485a" lineWidth={6} transparent opacity={0.35} />}
      {sdkSeg.length > 1 && <Line points={sdkSeg} color="#e8a0ab" lineWidth={2.4} />}
      {/* The aircraft (truth), the SDK's idea of where it is, and the error between them. */}
      <group ref={plane}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.32, 1.1, 4]} />
          <meshBasicMaterial color="#dfe1e6" />
        </mesh>
      </group>
      <mesh ref={sdkDot}>
        <sphereGeometry args={[0.28, 14, 10]} />
        <meshBasicMaterial color="#d0485a" />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <ringGeometry args={[0.96, 1, 72]} />
        <meshBasicMaterial color="#e8a0ab" transparent opacity={0.8} depthTest={false} />
      </mesh>
      <line>
        <bufferGeometry ref={link}>
          <bufferAttribute attach="attributes-position" args={[new Float32Array(6), 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#e8a0ab" depthTest={false} />
      </line>
      <OrbitControls ref={controls} enableDamping={false} maxPolarAngle={Math.PI * 0.49} minDistance={300} maxDistance={22000} />
    </>
  )
}

export default function ReplayScene({
  f,
  ctl,
  active,
  onTick,
}: {
  f: Flight
  ctl: MutableRefObject<Ctl>
  active: boolean
  onTick: (t: number) => void
}) {
  return (
    <Canvas
      className="!absolute inset-0"
      dpr={[1, 2]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 38, near: 30, far: 40000 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <color attach="background" args={['#23262e']} />
      <Scene f={f} ctl={ctl} onTick={onTick} />
    </Canvas>
  )
}
