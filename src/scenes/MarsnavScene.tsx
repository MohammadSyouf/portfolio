// WP-03: the MARSNAV GNSS/INS unit, modelled from a picture of the product: a chamfered
// matte black case with mounting ears, a threaded multi-pin connector, a gold SMA for the
// antenna, two green lights, and its axes printed on the lid. It does what the unit does:
// it is tilted by the pointer and reads out its own attitude. Proportions are read off the
// picture, so they are approximate; what is inside is not shown.
//
// Body axes, as on the lid: X out of the connector side (+z here), Y to its left (-x), Z up.
/* oxlint-disable react/immutability -- the readout is written every frame */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { GroundShadow, Studio, View } from './kit'
import { Box, Cyl, type V3 } from './parts'
import { damp, usePointer } from './pointer'
import type { SceneProps } from './Stage'

export type MarsnavProps = {
  /** Three elements that show roll, pitch and yaw. */
  readout: RefObject<(HTMLElement | null)[]>
}

const W = 1.34 // along the connector side
const D = 1.2
const H = 0.63
const CORNER = 0.17 // chamfer of the two upright corners on the connector side
const BACK = 0.018 // the two at the back are sharp
const TOP = 0.105 // chamfer round the lid

/** The case: an eight-sided block with a chamfered lid. Flat faces, each with its own texture coordinates. */
function caseGeometry(): THREE.BufferGeometry {
  const ring = (inset: number, y: number): THREE.Vector3[] => {
    const [x, z, c] = [W / 2 - inset, D / 2 - inset, CORNER - inset * 0.586]
    const b = BACK
    return [[x - c, z], [x, z - c], [x, -z + b], [x - b, -z], [-x + b, -z], [-x, -z + b], [-x, z - c], [-x + c, z]].map(([px, pz]) => new THREE.Vector3(px, y, pz))
  }
  const rings = [ring(0.018, 0), ring(0, 0.018), ring(0, H - TOP), ring(TOP, H)]
  const pos: number[] = []
  const uv: number[] = []
  const face = (pts: THREE.Vector3[]) => {
    const n = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).normalize()
    const u = new THREE.Vector3().crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), n).normalize()
    const w = new THREE.Vector3().crossVectors(n, u)
    for (let i = 1; i < pts.length - 1; i++) {
      for (const p of [pts[0], pts[i], pts[i + 1]]) {
        pos.push(p.x, p.y, p.z)
        uv.push(p.dot(u) * 1.5, p.dot(w) * 1.5)
      }
    }
  }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < 8; i++) face([rings[r][i], rings[r][(i + 1) % 8], rings[r + 1][(i + 1) % 8], rings[r + 1][i]])
  face(rings[3])
  face([...rings[0]].reverse())
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** A mounting ear, flowing out of the end of the case, with its screw hole. */
function earGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape()
  s.moveTo(-0.02, 0.36)
  s.bezierCurveTo(0.03, 0.22, 0.09, 0.145, 0.19, 0.13)
  s.absarc(0.2, 0, 0.13, Math.PI / 2, -Math.PI / 2, true)
  s.bezierCurveTo(0.09, -0.145, 0.03, -0.22, -0.02, -0.36)
  s.closePath()
  const h = new THREE.Path()
  h.absarc(0.205, 0, 0.052, 0, Math.PI * 2, true)
  s.holes.push(h)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.065, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 28 })
  g.rotateX(-Math.PI / 2)
  g.translate(0, 0.012, 0)
  return g
}

/** A threaded barrel along +z: `turns` ridges between radii a and b, open at the front. */
function barrel(b: number, a: number, bore: number, length: number, turns: number): THREE.LatheGeometry {
  const p: [number, number][] = [[b * 1.01, 0]]
  for (let i = 0; i < turns; i++) {
    const y = 0.02 + ((length - 0.035) * i) / turns
    const s = (length - 0.035) / turns
    p.push([a, y], [b, y + s * 0.35], [b, y + s * 0.6], [a, y + s * 0.95])
  }
  p.push([b * 0.97, length - 0.012], [b * 0.94, length], [bore, length], [bore, length * 0.35], [0.0001, length * 0.35])
  return new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), 56).rotateX(Math.PI / 2)
}

/** Fine grain for the powder coat. */
function grain(): THREE.CanvasTexture {
  const n = 256
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d')!
  const d = g.createImageData(n, n)
  let seed = 11
  for (let i = 0; i < n * n; i++) {
    seed = (seed * 16807) % 2147483647
    const v = 110 + (seed % 90)
    d.data.set([v, v, v, 255], i * 4)
  }
  g.putImageData(d, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(2, 2)
  t.anisotropy = 4
  return t
}

/** What is printed on the lid: the maker's name, and the axes. */
function lidPrint(): THREE.CanvasTexture {
  const [w, h] = [1536, 1230]
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const ink = '#85888e'
  g.fillStyle = g.strokeStyle = ink
  g.textBaseline = 'middle'
  g.font = '900 98px "Arial Black", "Helvetica Neue", Arial, sans-serif'
  g.fillText('MARS ROBOTICS', 90, h - 250, 700)
  g.fillStyle = '#e2452c'
  g.fillRect(800, h - 288, 58, 16)
  // Z out of the lid, X toward the connectors, Y to the left.
  g.translate(1150, 440)
  g.scale(1.22, 1.22)
  const [x, y] = [0, 0]
  g.lineWidth = 22
  g.beginPath()
  g.arc(x, y, 74, 0, Math.PI * 2)
  g.stroke()
  g.fillStyle = ink
  g.textAlign = 'center'
  g.font = '700 82px Arial, sans-serif'
  g.fillText('Z', x, y + 5)
  const arrow = (dx: number, dy: number, name: string) => {
    const [a, b] = [82, 250]
    g.beginPath()
    g.moveTo(x + dx * a, y + dy * a)
    g.lineTo(x + dx * b, y + dy * b)
    g.stroke()
    g.beginPath()
    g.moveTo(x + dx * (b + 78), y + dy * (b + 78))
    g.lineTo(x + dx * (b - 6) - dy * 44, y + dy * (b - 6) + dx * 44)
    g.lineTo(x + dx * (b - 6) + dy * 44, y + dy * (b - 6) - dx * 44)
    g.fill()
    g.fillText(name, x + dx * (b + 146), y + dy * (b + 134))
  }
  arrow(-1, 0, 'Y')
  arrow(0, 1, 'X')
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

const AXES: { rot: V3; at: V3; len: number; color: string }[] = [
  { rot: [Math.PI / 2, 0, 0], at: [-0.04, H * 0.42, D / 2], len: 0.62, color: '#8f223a' }, // X, out of the connector side
  { rot: [0, 0, Math.PI / 2], at: [-0.67, H / 2, 0.0], len: 0.62, color: '#504f3d' }, // Y, to the left
  { rot: [0, 0, 0], at: [0.274, H, -0.13], len: 0.62, color: '#484959' }, // Z, up
]

function Unit({ readout, still }: MarsnavProps & { still: boolean }) {
  const pointer = usePointer(1.15)
  const body = useRef<THREE.Group>(null)
  const pulse = useRef<THREE.MeshStandardMaterial>(null)
  const m = useMemo(() => {
    const std = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
    const bump = grain()
    return {
      bump,
      print: lidPrint(),
      coat: new THREE.MeshStandardMaterial({ color: '#25262a', roughness: 0.62, metalness: 0.18, bumpMap: bump, bumpScale: 0.6, flatShading: true }),
      ear: new THREE.MeshStandardMaterial({ color: '#25262a', roughness: 0.62, metalness: 0.18 }),
      nickel: std('#b9b7b0', 0.26, 0.95),
      gold: std('#d8982c', 0.24, 0.95),
      dark: std('#121316', 0.6),
      ptfe: std('#e9e6dd', 0.5),
    }
  }, [])
  const geo = useMemo(
    () => ({
      box: caseGeometry(),
      ear: earGeometry(),
      multi: barrel(0.128, 0.117, 0.1, 0.165, 7),
      sma: barrel(0.066, 0.056, 0.047, 0.145, 7),
      nutA: new THREE.CylinderGeometry(0.168, 0.168, 0.05, 6).rotateX(Math.PI / 2),
      nutB: new THREE.CylinderGeometry(0.105, 0.105, 0.042, 6).rotateX(Math.PI / 2),
    }),
    [],
  )
  useEffect(() => () => [...Object.values(m), ...Object.values(geo)].forEach((x) => x.dispose()), [m, geo])
  useEffect(() => {
    body.current?.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !(mesh.material as THREE.Material).transparent) mesh.castShadow = mesh.receiveShadow = true
    })
  }, [])

  // Attitude about the printed axes, radians.
  const att = useRef({ roll: 0.06, pitch: -0.1, yaw: 0.05 })
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = clock.elapsedTime
    const a = att.current
    if (!still) {
      const on = pointer.current.on
      a.roll = damp(a.roll, on ? pointer.current.x * 0.5 : 0.16 * Math.sin(t * 0.7), 4, dt)
      a.pitch = damp(a.pitch, on ? -pointer.current.y * 0.42 : -0.06 + 0.12 * Math.sin(t * 0.9 + 1), 4, dt)
      a.yaw = damp(a.yaw, on ? pointer.current.x * 0.35 : 0.42 * Math.sin(t * 0.32), 3, dt)
    }
    if (body.current) {
      // Yaw about Z, then pitch about Y (-x here), then roll about X (z here).
      body.current.rotation.set(-a.pitch, a.yaw, a.roll, 'YXZ')
      body.current.position.y = 0.2 + (still ? 0 : 0.02 * Math.sin(t * 1.1))
    }
    if (pulse.current) pulse.current.emissiveIntensity = still || t % 1 < 0.14 ? 2.4 : 0.3
    const out = readout.current
    ;[a.roll, a.pitch, a.yaw].forEach((v, i) => {
      const el = out?.[i]
      if (!el) return
      const deg = Math.round(THREE.MathUtils.radToDeg(v) * 10) / 10 || 0
      el.textContent = `${deg < 0 ? '−' : '+'}${Math.abs(deg).toFixed(1).padStart(4, '0')}°`
    })
  })

  const front = D / 2
  return (
    <group ref={body} position-y={0.2}>
      <mesh geometry={geo.box} material={m.coat} />
      <mesh geometry={geo.ear} material={m.ear} position={[W / 2, 0, 0]} />
      <mesh geometry={geo.ear} material={m.ear} position={[-W / 2, 0, 0]} rotation-y={Math.PI} />
      <mesh position={[0, H + 0.0015, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[W - TOP * 2, D - TOP * 2]} />
        <meshStandardMaterial map={m.print} transparent roughness={0.55} polygonOffset polygonOffsetFactor={-2} />
      </mesh>

      {/* The multi-pin connector: nut, threaded barrel, insert, keys and pins. */}
      <group position={[-0.34, 0.265, front]}>
        <mesh geometry={geo.nutA} material={m.nickel} position-z={0.025} />
        <Cyl at={[0, 0, 0.056]} r={0.142} h={0.014} axis="z" m={m.nickel} seg={48} />
        <mesh geometry={geo.multi} material={m.nickel} position-z={0.05} />
        <Cyl at={[0, 0, 0.115]} r={0.097} h={0.02} axis="z" m={m.dark} seg={40} />
        <Box at={[0, 0.092, 0.165]} size={[0.022, 0.018, 0.085]} m={m.dark} />
        {Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2).map((a) => (
          <Cyl key={a} at={[Math.cos(a) * 0.058, Math.sin(a) * 0.058, 0.145]} r={0.0075} h={0.06} axis="z" m={m.gold} seg={12} />
        ))}
        <Cyl at={[0, 0, 0.145]} r={0.0075} h={0.06} axis="z" m={m.gold} seg={12} />
      </group>

      {/* The antenna connector. */}
      <group position={[0.2, 0.255, front]}>
        <Cyl at={[0, 0, 0.006]} r={0.112} h={0.012} axis="z" m={m.gold} seg={40} />
        <mesh geometry={geo.nutB} material={m.gold} position-z={0.034} />
        <mesh geometry={geo.sma} material={m.gold} position-z={0.05} />
        <Cyl at={[0, 0, 0.13]} r={0.045} h={0.07} axis="z" m={m.ptfe} seg={32} />
        <Cyl at={[0, 0, 0.167]} r={0.011} h={0.01} axis="z" m={m.gold} seg={16} />
      </group>

      {/* Two green lights: one steady, one beating once a second. */}
      {[0.345, 0.195].map((y, i) => (
        <mesh key={y} position={[0.415, y, front - 0.004]}>
          <sphereGeometry args={[0.031, 24, 18]} />
          <meshStandardMaterial ref={i ? pulse : undefined} color="#0a4d17" emissive="#0f8f2b" emissiveIntensity={i ? 0.35 : 0.8} roughness={0.25} />
        </mesh>
      ))}

      {AXES.map((a) => (
        <group key={a.color} position={a.at} rotation={a.rot}>
          <mesh position-y={a.len / 2}>
            <cylinderGeometry args={[0.0065, 0.0065, a.len, 10]} />
            <meshBasicMaterial color={a.color} transparent />
          </mesh>
          <mesh position-y={a.len + 0.03}>
            <coneGeometry args={[0.026, 0.085, 18]} />
            <meshBasicMaterial color={a.color} transparent />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function Look() {
  useFrame(({ camera }) => camera.lookAt(0.02, 0.5, 0.05))
  return null
}

export default function MarsnavScene({ readout, ...rest }: SceneProps & MarsnavProps) {
  return (
    <View {...rest} fov={27} position={[2.75, 2.75, 3.65]} shadows>
      <Studio intensity={0.75} sun={false} />
      <directionalLight
        position={[-1.2, 4.2, 3]}
        intensity={2.6}
        color="#fff6ea"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.008}
        shadow-camera-left={-1.4}
        shadow-camera-right={1.4}
        shadow-camera-top={1.4}
        shadow-camera-bottom={-1.4}
      />
      <Look />
      <GroundShadow size={3.1} opacity={0.5} y={-0.06} />
      <Unit readout={readout} still={rest.still} />
    </View>
  )
}
