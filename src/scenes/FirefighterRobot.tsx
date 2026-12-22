// The JUST Fighters firefighter robot, modelled from the team's CAD drawing: a dark body
// with a faceted copper nose, small wheels in front and large ones behind, a turntable, a
// truss arm with geared joints, and a toothed scoop with two jaws. Proportions are read
// off the drawing, so they are approximate. The radio module on the roof is not in the drawing. The robot faces +z; its wheels stand on y = 0.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Box, Cyl, NrfModule, type V3 } from './parts'
import { side } from './shapes'

/** Joint angles in radians: turntable, column lean, arm lift, and how far each jaw is open. */
export type FirefighterPose = { yaw: number; shoulder: number; elbow: number; jaw: number }

const W = 0.425 // half width of the body
const ROOF = 0.6
const COLUMN = 0.84
const ARM = 0.8

function materials() {
  const std = (color: string, roughness: number, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra })
  return {
    body: std('#4b4b4f', 0.55, 0.1, { flatShading: true }),
    copper: std('#a2541f', 0.42, 0.15, { flatShading: true }),
    tyre: std('#a34a14', 0.45, 0.05),
    grey: std('#c3c5c9', 0.5, 0.1),
    rim: std('#d6d8dd', 0.3, 0.6),
    alloy: std('#a3a8bd', 0.36, 0.55, { side: THREE.DoubleSide }),
    gear: std('#a59c8c', 0.4, 0.6),
    black: std('#121316', 0.42, 0.1),
    blue: std('#2459c9', 0.4),
    green: std('#1a8a2c', 0.45),
    bone: std('#e6e1d6', 0.6),
    plug: std('#a4511c', 0.5),
    wireRed: std('#c4141c', 0.4),
    wireBlack: std('#1b1c20', 0.4),
  }
}
type Mats = ReturnType<typeof materials>

/** Words as a transparent decal. */
function decal(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const FACE = '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif'

/** One face of the truss: a plate along +y with rounded triangular windows. */
function truss(length: number, width: number, bays: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape()
  s.moveTo(-width / 2, 0)
  s.lineTo(width / 2, 0)
  s.lineTo(width / 2, length)
  s.lineTo(-width / 2, length)
  s.closePath()
  const m = width * 0.13
  const [x0, x1] = [-width / 2 + m, width / 2 - m]
  const bay = (length - 0.1) / bays
  const hole = (pts: [number, number][]) => {
    // Corners are cut with a quadratic, as in the drawing's filleted windows.
    const h = new THREE.Path()
    const k = 0.2
    pts.forEach((p, i) => {
      const a = pts[(i + pts.length - 1) % pts.length]
      const b = pts[(i + 1) % pts.length]
      const from: [number, number] = [p[0] + (a[0] - p[0]) * k, p[1] + (a[1] - p[1]) * k]
      const to: [number, number] = [p[0] + (b[0] - p[0]) * k, p[1] + (b[1] - p[1]) * k]
      if (i === 0) h.moveTo(...from)
      else h.lineTo(...from)
      h.quadraticCurveTo(p[0], p[1], to[0], to[1])
    })
    h.closePath()
    s.holes.push(h)
  }
  for (let i = 0; i < bays; i++) {
    const y0 = 0.05 + i * bay + m * 0.45
    const y1 = 0.05 + (i + 1) * bay - m * 0.45
    const d = m * 0.75
    if (i % 2) {
      hole([[x0, y0 + d], [x1 - d, y1], [x0, y1]])
      hole([[x0 + d, y0], [x1, y0], [x1, y1 - d]])
    } else {
      hole([[x1, y0 + d], [x1, y1], [x0 + d, y1]])
      hole([[x0, y0], [x1 - d, y0], [x0, y1 - d]])
    }
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false, curveSegments: 5 })
  g.translate(0, 0, -0.005)
  return g
}

function gearShape(r: number, teeth: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape()
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2
    const p = (Math.PI * 2) / teeth
    const at = (rr: number, k: number): [number, number] => [Math.cos(a + p * k) * rr, Math.sin(a + p * k) * rr]
    if (i === 0) s.moveTo(...at(r * 0.86, 0))
    else s.lineTo(...at(r * 0.86, 0))
    s.lineTo(...at(r * 0.86, 0.25))
    s.lineTo(...at(r * 1.06, 0.38))
    s.lineTo(...at(r * 1.06, 0.62))
    s.lineTo(...at(r * 0.86, 0.75))
  }
  s.closePath()
  const h = new THREE.Path()
  h.absarc(0, 0, r * 0.16, 0, Math.PI * 2, true)
  s.holes.push(h)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false })
  g.translate(0, 0, -0.012)
  g.rotateY(Math.PI / 2) // its axle along x
  return g
}

/** One jaw of the scoop, hinged at the origin and reaching toward +y: a bent sheet with cheeks and teeth. */
function jawShapes() {
  const width = 0.52
  const reach = 0.34
  const sheet = new THREE.Shape()
  const n = 13
  sheet.moveTo(-width / 2, 0)
  sheet.lineTo(-width / 2, reach)
  for (let i = 0; i < n; i++) {
    const x = -width / 2 + (i / n) * width
    sheet.lineTo(x + width / n / 2, reach + 0.042)
    sheet.lineTo(x + width / n, reach)
  }
  sheet.lineTo(width / 2, 0)
  sheet.closePath()
  const plate = new THREE.ExtrudeGeometry(sheet, { depth: 0.01, bevelEnabled: false })
  const cheek = side([[0, 0], [0.13, 0.05], [0.13, 0.05], [0.012, 0.33]], 0.01)
  const back = new THREE.BoxGeometry(width, 0.01, 0.14)
  back.rotateX(-0.36)
  back.translate(0, 0.024, 0.066)
  return { plate, cheek, back }
}

/** The faceted nose, as flat triangles. `copper` and `dark` are separate so each has its own colour. */
function nose() {
  const A: V3 = [0.3, ROOF, 0.48]
  const B: V3 = [W, ROOF, 0.3]
  const C: V3 = [0.31, 0.34, 0.78]
  const E: V3 = [0.3, 0.1, 0.76]
  const F: V3 = [W, 0.1, 0.46]
  const G: V3 = [W, 0.36, 0.44]
  const mir = ([x, y, z]: V3): V3 => [-x, y, z]
  const build = (tris: V3[][]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3))
    g.computeVertexNormals()
    return g
  }
  const both = (t: V3[]): V3[][] => [t, [mir(t[0]), mir(t[2]), mir(t[1])]]
  const quad = (a: V3, b: V3, c: V3, d: V3): V3[][] => [[a, b, c], [a, c, d]]
  return {
    copper: build([...quad(mir(A), mir(C), C, A), ...both([A, G, B]), ...both([C, F, G])]),
    dark: build([...quad(mir(C), mir(E), E, C), ...both([A, C, G]), ...both([C, E, F]), ...quad(mir(B), mir(A), A, B), ...quad(mir(E), mir(F), F, E)]),
  }
}

function Wheel({ r, w, holes, m }: { r: number; w: number; holes: boolean; m: Mats }) {
  const geo = useMemo(() => {
    const ring = (pts: [number, number][]) => {
      const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 56)
      g.rotateZ(Math.PI / 2)
      return g
    }
    const h = w / 2
    return {
      tyre: ring([[r * 0.76, -h], [r * 0.94, -h], [r, -h + r * 0.06], [r, h - r * 0.06], [r * 0.94, h], [r * 0.76, h]]),
      rim: ring([[r * 0.62, -h - 0.004], [r * 0.77, -h - 0.004], [r * 0.77, h + 0.004], [r * 0.62, h + 0.004], [r * 0.62, -h - 0.004]]),
    }
  }, [r, w])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])
  return (
    <group>
      <mesh geometry={geo.tyre} material={m.tyre} />
      <mesh geometry={geo.rim} material={m.rim} />
      <Cyl r={r * 0.63} h={w * 0.35} axis="x" m={m.rim} seg={40} />
      <Cyl r={r * 0.09} h={w * 0.5} axis="x" m={m.gear} seg={16} />
      {holes &&
        [0, 1, 2, 3].map((i) => (
          <Cyl key={i} at={[0, Math.cos((i * Math.PI) / 2 + 0.5) * r * 0.38, Math.sin((i * Math.PI) / 2 + 0.5) * r * 0.38]} r={r * 0.09} h={w * 0.36} axis="x" m={m.black} seg={16} />
        ))}
    </group>
  )
}

/** A standard servo, long side along y, its output shaft along x. */
const Servo = ({ at, rot, m }: { at: V3; rot?: V3; m: Mats }) => (
  <group position={at} rotation={rot}>
    <Box size={[0.13, 0.13, 0.065]} m={m.black} />
    <Box at={[0.035, 0, 0]} size={[0.012, 0.18, 0.065]} m={m.black} />
    <Box at={[0, -0.02, 0.034]} size={[0.07, 0.05, 0.002]} m={m.plug} />
    <Cyl at={[0.075, 0.035, 0]} r={0.02} h={0.02} axis="x" m={m.gear} seg={16} />
  </group>
)

export default function FirefighterRobot({ pose, receiver }: { pose: RefObject<FirefighterPose>; receiver: RefObject<THREE.Group | null> }) {
  const m = useMemo(() => materials(), [])
  const geo = useMemo(() => {
    const n = nose()
    const jaw = jawShapes()
    return {
      // The body from the side, with the opening for the front wheels.
      body: side([[-0.76, 0.1], [0.06, 0.1], [0.1, 0.3], [0.45, 0.32], [0.44, 0.36], [0.3, ROOF], [-0.76, ROOF]], W * 2),
      noseCopper: n.copper,
      noseDark: n.dark,
      column: truss(COLUMN, 0.17, 6),
      columnSide: truss(COLUMN, 0.15, 6),
      arm: truss(ARM, 0.14, 6),
      armTop: truss(ARM, 0.15, 5),
      gear: gearShape(0.085, 22),
      gearSmall: gearShape(0.062, 18),
      jawPlate: jaw.plate,
      jawCheek: jaw.cheek,
      jawBack: jaw.back,
      lead1: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.12, 0.6, -0.62], [-0.16, 0.7, -0.68], [-0.2, 0.76, -0.8], [-0.22, 0.84, -0.86]].map((p) => new THREE.Vector3(...(p as V3)))), 24, 0.014, 8),
      lead2: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.17, 0.6, -0.62], [-0.2, 0.68, -0.7], [-0.235, 0.75, -0.8], [-0.25, 0.84, -0.86]].map((p) => new THREE.Vector3(...(p as V3)))), 24, 0.014, 8),
    }
  }, [])
  const words = useMemo(
    () => ({
      hood: decal(768, 512, (g) => {
        g.fillStyle = '#2c2c2f'
        g.font = `700 235px ${FACE}`
        g.fillText('JUST', 384, 165, 560)
        g.font = `700 140px ${FACE}`
        g.fillText('FIGHTERS', 384, 370, 540)
      }),
      usb: decal(1024, 512, (g) => {
        g.fillStyle = g.strokeStyle = '#c06a2b'
        g.font = `700 170px ${FACE}`
        g.fillText('USB HERE', 512, 130, 940)
        g.lineWidth = 24
        g.beginPath()
        g.moveTo(800, 235)
        g.lineTo(800, 400)
        g.lineTo(640, 400)
        g.moveTo(700, 350)
        g.lineTo(636, 400)
        g.lineTo(700, 450)
        g.stroke()
      }),
      pack: decal(512, 256, (g) => {
        g.fillStyle = '#0c2a10'
        g.font = `italic 700 96px ${FACE}`
        g.fillText('4000', 230, 128)
        g.font = `700 44px ${FACE}`
        g.fillText('mAh', 375, 142)
      }),
    }),
    [],
  )
  useEffect(
    () => () => {
      Object.values(m).forEach((x) => x.dispose())
      Object.values(geo).forEach((x) => x.dispose())
      Object.values(words).forEach((x) => x.dispose())
    },
    [m, geo, words],
  )

  const table = useRef<THREE.Group>(null)
  const column = useRef<THREE.Group>(null)
  const arm = useRef<THREE.Group>(null)
  const jaws = useRef<(THREE.Group | null)[]>([])
  const elbowGears = useRef<(THREE.Mesh | null)[]>([])
  const jawGears = useRef<(THREE.Mesh | null)[]>([])
  useFrame(() => {
    const p = pose.current
    if (table.current) table.current.rotation.y = p.yaw
    if (column.current) column.current.rotation.x = p.shoulder
    // The arm lies along its own +y; at zero lift it points level to the front.
    if (arm.current) arm.current.rotation.x = Math.PI / 2 - p.elbow - p.shoulder
    // Each pair of gears turns with its joint, in opposite directions.
    elbowGears.current.forEach((g, i) => g && (g.rotation.x = (i ? 1 : -1) * p.elbow * 1.6 + i * 0.14))
    jaws.current.forEach((j, i) => j && (j.rotation.x = (i ? 1 : -1) * p.jaw))
    jawGears.current.forEach((g, i) => g && (g.rotation.x = (i ? 1 : -1) * p.jaw * 1.4 + i * 0.17))
  })

  return (
    <group>
      <mesh geometry={geo.body} material={m.body} />
      <mesh geometry={geo.noseCopper} material={m.copper} />
      <mesh geometry={geo.noseDark} material={m.body} />
      {/* The running gear seen in the wheel opening. */}
      <Box at={[0, 0.19, 0.3]} size={[0.56, 0.2, 0.42]} m={m.black} />
      <Box at={[0, 0.19, 0.115]} size={[0.8, 0.17, 0.02]} m={m.bone} />
      <Cyl at={[0, 0.14, 0.29]} r={0.02} h={0.74} axis="x" m={m.rim} />
      <Cyl at={[0, 0.22, -0.48]} r={0.025} h={0.9} axis="x" m={m.rim} />
      {/* The roof plate's seam. */}
      <Box at={[0, ROOF + 0.004, -0.12]} size={[W * 2 + 0.006, 0.012, 0.76]} m={m.body} />

      {/* Lettering and the badge on the nose; the USB port on the left side. */}
      <mesh position={[0, 0.4785, 0.6375]} rotation-x={-Math.atan2(0.3, 0.26)}>
        <planeGeometry args={[0.56, 0.373]} />
        <meshStandardMaterial map={words.hood} transparent roughness={0.6} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      <Cyl at={[0, 0.225, 0.772]} r={0.05} h={0.014} axis="z" m={m.copper} seg={32} />
      <Cyl at={[0, 0.225, 0.778]} r={0.016} h={0.014} axis="z" m={m.black} seg={20} />
      <mesh position={[W + 0.004, 0.33, -0.07]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[0.54, 0.27]} />
        <meshStandardMaterial map={words.usb} transparent roughness={0.6} />
      </mesh>
      <Box at={[W + 0.002, 0.225, 0.02]} size={[0.012, 0.062, 0.062]} m={m.rim} />
      <Box at={[W + 0.006, 0.225, 0.02]} size={[0.012, 0.04, 0.04]} m={m.black} />

      {[1, -1].map((s) => (
        <group key={s}>
          <group position={[s * 0.4, 0.14, 0.29]}>
            <Wheel r={0.14} w={0.13} holes={false} m={m} />
          </group>
          <group position={[s * 0.49, 0.22, -0.48]}>
            <Wheel r={0.22} w={0.2} holes m={m} />
          </group>
        </group>
      ))}

      {/* The battery in its tray, and its lead. */}
      <Box at={[0, ROOF + 0.012, -0.625]} size={[0.8, 0.03, 0.25]} m={m.bone} />
      <Box at={[0.04, ROOF + 0.024, -0.625]} size={[0.66, 0.03, 0.2]} m={m.black} />
      <Box at={[0.04, ROOF + 0.036, -0.625]} size={[0.6, 0.02, 0.165]} m={m.green} />
      <mesh position={[0.04, ROOF + 0.048, -0.625]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[0.32, 0.16]} />
        <meshStandardMaterial map={words.pack} transparent roughness={0.6} />
      </mesh>
      <mesh geometry={geo.lead1} material={m.wireRed} />
      <mesh geometry={geo.lead2} material={m.wireBlack} />
      <Box at={[-0.235, 0.88, -0.875]} rot={[-0.3, 0, 0]} size={[0.07, 0.085, 0.045]} m={m.plug} />

      {/* The nRF module that hears the glove. */}
      <group position={[0.31, ROOF + 0.02, -0.4]} ref={receiver}>
        <NrfModule black={m.black} gold={m.gear} steel={m.rim} />
      </group>

      {/* The turntable: a base ring, then two halves with a slot for the column. */}
      <Cyl at={[0, ROOF + 0.06, -0.08]} r={0.3} h={0.1} m={m.grey} seg={64} />
      <group ref={table} position={[0, ROOF + 0.11, -0.08]}>
        {[0, Math.PI].map((a) => (
          <mesh key={a} rotation-y={a} position-y={0.03} material={m.grey}>
            <cylinderGeometry args={[0.298, 0.298, 0.07, 40, 1, false, 0.36, Math.PI - 0.72]} />
          </mesh>
        ))}
        {/* The round sensor and its small servo. */}
        <Box at={[0.02, 0.09, 0.225]} size={[0.085, 0.045, 0.06]} m={m.blue} />
        <Cyl at={[0.02, 0.01, 0.29]} r={0.078} h={0.03} axis="z" m={m.rim} seg={40} />
        <Cyl at={[0.02, 0.01, 0.302]} r={0.066} h={0.012} axis="z" m={m.grey} seg={40} />

        <group ref={column}>
          {/* The column: four truss plates. */}
          {[1, -1].map((s) => (
            <group key={s}>
              <mesh geometry={geo.columnSide} material={m.alloy} position={[s * 0.085, 0, 0]} rotation-y={Math.PI / 2} />
              <mesh geometry={geo.column} material={m.alloy} position={[0, 0, s * 0.075]} />
            </group>
          ))}
          {/* The elbow: a drum, two gears and the servo behind them. */}
          <group position-y={COLUMN}>
            <Cyl r={0.08} h={0.2} axis="x" m={m.alloy} seg={36} />
            <Servo at={[0.06, -0.085, -0.15]} rot={[0.35, 0, 0]} m={m} />
            <Box at={[0.0, -0.13, -0.11]} size={[0.15, 0.012, 0.16]} rot={[-0.5, 0, 0]} m={m.alloy} />
            <mesh ref={(el) => { elbowGears.current[0] = el }} geometry={geo.gear} material={m.gear} position-x={0.135} />
            <mesh ref={(el) => { elbowGears.current[1] = el }} geometry={geo.gear} material={m.gear} position={[0.135, -0.05, -0.157]} />
            <Cyl at={[0.13, 0, 0]} r={0.013} h={0.06} axis="x" m={m.black} seg={12} />

            <group ref={arm}>
              {[1, -1].map((s) => (
                <group key={s}>
                  <mesh geometry={geo.arm} material={m.alloy} position={[s * 0.075, 0, 0]} rotation-y={Math.PI / 2} />
                  <mesh geometry={geo.armTop} material={m.alloy} position={[0, 0, s * 0.07]} />
                </group>
              ))}
              {/* The wrist: one servo above, one below, two meshed gears, and the jaws. */}
              <group position-y={ARM}>
                <Servo at={[-0.02, -0.06, -0.15]} rot={[0, 0, Math.PI / 2]} m={m} />
                <Servo at={[0.03, 0.02, 0.13]} m={m} />
                <Box at={[0, 0.03, 0]} size={[0.24, 0.12, 0.13]} m={m.alloy} />
                {[0, 1].map((i) => (
                  <mesh key={i} ref={(el) => { jawGears.current[i] = el }} geometry={geo.gearSmall} material={m.gear} position={[0.14, 0.05, (i ? 1 : -1) * 0.058]} />
                ))}
                {[0, 1].map((i) => (
                  <group key={i} position={[0, 0.08, (i ? 1 : -1) * 0.05]} ref={(el) => { jaws.current[i] = el }}>
                    {/* Each jaw bulges outward, and its teeth meet the other's. */}
                    <group rotation-y={i ? 0 : Math.PI}>
                      <group rotation-x={-0.33} position={[0, 0.045, 0.125]}>
                        <mesh geometry={geo.jawPlate} material={m.alloy} />
                      </group>
                      <mesh geometry={geo.jawBack} material={m.alloy} />
                      {[1, -1].map((s) => (
                        <mesh key={s} geometry={geo.jawCheek} material={m.alloy} position-x={s * 0.255} />
                      ))}
                    </group>
                  </group>
                ))}
              </group>
            </group>
          </group>
        </group>
      </group>
    </group>
  )
}
