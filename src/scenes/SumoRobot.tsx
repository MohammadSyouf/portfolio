// The SUMO robot, modelled from photographs of the real one: the red blade with its LED
// strip, two sloped black blocks with a strip each, cast gearboxes, two wide
// fluorescent tyres on aluminium rims, the red servo tower with the two-axis camera, and
// the Jetson Nano with its antennas behind. Proportions are read off the photos, so they
// are approximate. The robot faces +z; its wheels stand on y = 0.
/* oxlint-disable react/immutability -- the ribbon's buffer is written every frame */
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Box, Cyl, type V3 } from './parts'
import { side } from './shapes'

const SLOPE = (50 * Math.PI) / 180 // blade and blocks, from the floor
const BLADE_W = 1.06
const LIP = 0.062 // the blade's top edge, tipped toward the front, where its strip sits
const LIP_TILT = 0.6
const TOWER_TOP = 0.7

function materials() {
  const std = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  return {
    red: std('#8a0b14', 0.3, 0.05),
    tyre: new THREE.MeshStandardMaterial({ color: '#f02a10', roughness: 0.55, emissive: '#ff2a10', emissiveIntensity: 0.25 }),
    black: std('#0e0f12', 0.5, 0.1),
    board: std('#15231f', 0.5, 0.15),
    fins: std('#17181c', 0.42, 0.5),
    alu: std('#d3d6da', 0.24, 0.9),
    cast: std('#94979c', 0.42, 0.8),
    steel: std('#b9bcc2', 0.3, 0.85),
    servo: std('#1f45c4', 0.32, 0.05),
    white: std('#f3f4f6', 0.5),
    gold: std('#c99a3a', 0.35, 0.8),
    plug: std('#e2992f', 0.5),
    led: new THREE.MeshStandardMaterial({ color: '#fff6df', roughness: 0.3, emissive: '#ffe9b8', emissiveIntensity: 0.55 }),
    ribbon: new THREE.MeshStandardMaterial({ color: '#f4f5f7', roughness: 0.6, side: THREE.DoubleSide }),
  }
}
type Mats = ReturnType<typeof materials>

function tube(points: V3[], r: number): THREE.TubeGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 36, r, 7)
}

/** A strip of LEDs lying along local x, facing local y. */
function Strip({ length, count, width = 0.046, m }: { length: number; count: number; width?: number; m: Mats }) {
  const leds = useRef<THREE.InstancedMesh>(null)
  const parts = useRef<THREE.InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new THREE.Object3D()
    for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count - 0.5) * length
      o.position.set(x, 0.007, 0)
      o.updateMatrix()
      leds.current?.setMatrixAt(i, o.matrix)
      o.position.set(x + length / count / 2, 0.005, 0.004)
      o.updateMatrix()
      parts.current?.setMatrixAt(i, o.matrix)
    }
    if (leds.current) leds.current.instanceMatrix.needsUpdate = true
    if (parts.current) parts.current.instanceMatrix.needsUpdate = true
  }, [length, count])
  return (
    <group>
      <Box size={[length, 0.005, width]} m={m.white} />
      <instancedMesh ref={leds} args={[undefined, m.led, count]}>
        <boxGeometry args={[0.028, 0.012, 0.028]} />
      </instancedMesh>
      <instancedMesh ref={parts} args={[undefined, m.black, count - 1]}>
        <boxGeometry args={[0.008, 0.006, 0.014]} />
      </instancedMesh>
    </group>
  )
}

function Wheel({ m, spin }: { m: Mats; spin: (el: THREE.Group | null) => void }) {
  const geo = useMemo(() => {
    const ring = (pts: [number, number][]) => {
      const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 56)
      g.rotateZ(Math.PI / 2)
      return g
    }
    const w = 0.135
    return {
      tyre: ring([[0.164, -w], [0.192, -w], [0.2, -w + 0.012], [0.2, w - 0.012], [0.192, w], [0.164, w]]),
      rim: ring([[0.136, -w - 0.004], [0.166, -w - 0.004], [0.166, w + 0.004], [0.136, w + 0.004], [0.136, -w - 0.004]]),
    }
  }, [])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])
  return (
    <group ref={spin}>
      <mesh geometry={geo.tyre} material={m.tyre} />
      <mesh geometry={geo.rim} material={m.alu} />
      {/* The hub sits deep inside the tube. */}
      <Cyl r={0.137} h={0.02} axis="x" m={m.cast} seg={40} />
      <Cyl r={0.035} h={0.07} axis="x" m={m.steel} />
      {[0, 1, 2, 3].map((i) => (
        <Cyl key={i} at={[0, Math.cos((i * Math.PI) / 2) * 0.08, Math.sin((i * Math.PI) / 2) * 0.08]} r={0.012} h={0.034} axis="x" m={m.black} seg={10} />
      ))}
    </group>
  )
}

function Antenna({ at, rot, m }: { at: V3; rot: V3; m: Mats }) {
  const whip = useMemo(
    () => new THREE.LatheGeometry([[0.001, 0], [0.03, 0], [0.032, 0.1], [0.031, 0.34], [0.017, 0.52], [0.014, 0.76], [0.016, 0.775], [0.015, 0.8], [0.001, 0.806]].map(([x, y]) => new THREE.Vector2(x, y)), 20),
    [],
  )
  useEffect(() => () => whip.dispose(), [whip])
  return (
    <group position={at}>
      <Cyl r={0.022} h={0.07} axis="z" at={[0, 0, 0.05]} m={m.gold} />
      <Cyl r={0.03} h={0.075} axis="x" m={m.black} />
      <group rotation={rot}>
        <mesh geometry={whip} material={m.black} />
      </group>
    </group>
  )
}

function JetsonNano({ m }: { m: Mats }) {
  return (
    <group position={[0, 0.64, -0.34]} rotation={[-0.05, 0, 0]}>
      <Box size={[0.48, 0.012, 0.38]} m={m.board} />
      <Box at={[0, 0.034, -0.03]} size={[0.34, 0.012, 0.25]} m={m.board} />
      {/* Heat sink. */}
      <Box at={[0, 0.056, -0.04]} size={[0.3, 0.03, 0.22]} m={m.fins} />
      {Array.from({ length: 10 }, (_, i) => (
        <Box key={i} at={[0, 0.105, -0.142 + i * 0.0227]} size={[0.3, 0.075, 0.008]} m={m.fins} />
      ))}
      {/* Ports on the front edge: power, HDMI, two USB pairs, Ethernet. */}
      <Box at={[-0.205, 0.026, 0.155]} size={[0.045, 0.042, 0.06]} m={m.black} />
      <Box at={[-0.13, 0.03, 0.15]} size={[0.075, 0.05, 0.075]} m={m.steel} />
      {[-0.04, 0.05].map((x) => (
        <group key={x} position={[x, 0.044, 0.15]}>
          <Box size={[0.072, 0.078, 0.09]} m={m.steel} />
          <Box at={[0, 0.018, 0.043]} size={[0.054, 0.018, 0.008]} m={m.servo} />
          <Box at={[0, -0.018, 0.043]} size={[0.054, 0.018, 0.008]} m={m.servo} />
        </group>
      ))}
      <Box at={[0.15, 0.042, 0.145]} size={[0.082, 0.072, 0.1]} m={m.steel} />
      <Box at={[0.15, 0.036, 0.193]} size={[0.058, 0.044, 0.008]} m={m.black} />
      {/* The 40-pin header, where the servo wires go. */}
      <Box at={[0.222, 0.02, -0.03]} size={[0.026, 0.03, 0.26]} m={m.black} />
      <Box at={[0.222, 0.044, -0.03]} size={[0.012, 0.024, 0.25]} m={m.gold} />
    </group>
  )
}

function Gearbox({ x, m }: { x: number; m: Mats }) {
  const plate = useMemo(() => side([[0.13, 0.17], [0.15, 0.24], [-0.02, 0.5], [-0.07, 0.52], [-0.2, 0.47], [-0.28, 0.33], [-0.27, 0.14], [-0.18, 0.07], [0.04, 0.07]], 0.06, 0.008), [])
  const s = Math.sign(x)
  const out = 0.034 * s
  useEffect(() => () => plate.dispose(), [plate])
  return (
    <group position-x={x}>
      <mesh geometry={plate} material={m.cast} />
      {/* Cast ribs, bosses and screws. */}
      <Box at={[out, 0.33, -0.05]} size={[0.012, 0.02, 0.22]} rot={[0.9, 0, 0]} m={m.cast} />
      <Box at={[out, 0.36, -0.12]} size={[0.012, 0.02, 0.18]} rot={[-0.4, 0, 0]} m={m.cast} />
      <Box at={[out, 0.24, 0.03]} size={[0.012, 0.02, 0.17]} rot={[0.3, 0, 0]} m={m.cast} />
      {([[0.44, -0.17], [0.4, -0.22], [0.13, 0.05], [0.13, 0.0]] as const).map(([y, z]) => (
        <group key={`${y}${z}`}>
          <Cyl at={[out * 1.3, y, z]} r={0.024} h={0.05} axis="x" m={m.cast} />
          <Cyl at={[out * 2.05, y, z]} r={0.011} h={0.006} axis="x" m={m.black} seg={12} />
        </group>
      ))}
      {([[0.475, -0.05], [0.215, 0.115], [0.3, -0.24]] as const).map(([y, z]) => (
        <Cyl key={`${y}${z}`} at={[out, y, z]} r={0.015} h={0.016} axis="x" m={m.steel} seg={6} />
      ))}
    </group>
  )
}

const WIRES: { color: string; r: number; pts: V3[] }[] = [
  // Strip supply: green and blue, from the blade up over the left block to the board.
  { color: '#0f8a4c', r: 0.0075, pts: [[-0.1, 0.56, -0.05], [-0.15, 0.66, -0.03], [-0.2, 0.66, -0.12], [-0.17, 0.6, -0.25]] },
  { color: '#2448b8', r: 0.0075, pts: [[-0.12, 0.55, -0.04], [-0.2, 0.62, -0.02], [-0.27, 0.6, -0.14], [-0.2, 0.58, -0.3]] },
  { color: '#0f8a4c', r: 0.007, pts: [[-0.09, 0.31, 0.24], [-0.03, 0.33, 0.27], [0.04, 0.33, 0.27], [0.09, 0.31, 0.24]] },
  // Motor leads, both sides.
  { color: '#2a62d8', r: 0.012, pts: [[-0.3, 0.33, -0.2], [-0.33, 0.45, -0.14], [-0.28, 0.56, -0.16], [-0.18, 0.55, -0.3]] },
  { color: '#6b4a34', r: 0.012, pts: [[-0.29, 0.3, -0.24], [-0.33, 0.5, -0.22], [-0.25, 0.58, -0.22], [-0.15, 0.55, -0.34]] },
  { color: '#2a62d8', r: 0.012, pts: [[0.27, 0.34, -0.02], [0.35, 0.44, -0.02], [0.32, 0.55, -0.1], [0.2, 0.56, -0.26]] },
  // Servo wires: the flat rainbow cable, looping out on the right.
  ...['#23252b', '#7a5bb5', '#2f6fd6', '#1c9a5c', '#8a8f9c'].map((color, i) => ({
    color,
    r: 0.0065,
    pts: [[0.222, 0.71, -0.42 + i * 0.014], [0.34 + i * 0.008, 0.9 + i * 0.012, -0.38 + i * 0.008], [0.42 + i * 0.01, 0.94 + i * 0.012, -0.2 + i * 0.01], [0.36 + i * 0.01, 0.76 + i * 0.01, -0.06 + i * 0.012], [0.2, 0.64 + i * 0.01, -0.03], [0.09, 0.64 + i * 0.01, -0.04]] as V3[],
  })),
  { color: '#e07a2c', r: 0.0065, pts: [[0.05, 0.86, -0.06], [0.16, 0.86, -0.08], [0.22, 0.76, -0.08], [0.2, 0.62, -0.05]] },
  // Battery lead, out at the back left.
  { color: '#4b2f2a', r: 0.011, pts: [[-0.2, 0.4, -0.45], [-0.32, 0.38, -0.55], [-0.4, 0.44, -0.6], [-0.45, 0.5, -0.63]] },
]

function Wires() {
  const list = useMemo(() => WIRES.map((w) => ({ g: tube(w.pts, w.r), m: new THREE.MeshStandardMaterial({ color: w.color, roughness: 0.5 }) })), [])
  useEffect(
    () => () =>
      list.forEach((w) => {
        w.g.dispose()
        w.m.dispose()
      }),
    [list],
  )
  return list.map((w, i) => <mesh key={i} geometry={w.g} material={w.m} />)
}

const RIB = 28
const ROOT = new THREE.Vector3(-0.17, 0.665, -0.27) // where the ribbon leaves the board

/** The white camera cable. It is re-shaped every frame, so it bends as the camera turns. */
function Ribbon({ camera, m }: { camera: RefObject<THREE.Group | null>; m: Mats }) {
  const mesh = useRef<THREE.Mesh>(null)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RIB + 1) * 6), 3))
    const idx: number[] = []
    for (let i = 0; i < RIB; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    return g
  }, [])
  useEffect(() => () => geo.dispose(), [geo])
  const v = useMemo(() => ({ inv: new THREE.Matrix4(), end: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), p: new THREE.Vector3(), w: new THREE.Vector3(), c: new THREE.CubicBezierCurve3() }), [])
  useFrame(() => {
    const cam = camera.current
    const parent = mesh.current?.parent
    if (!cam || !parent) return
    cam.updateWorldMatrix(true, false)
    v.inv.copy(parent.matrixWorld).invert().multiply(cam.matrixWorld) // camera -> robot
    v.end.set(0, 0.062, -0.012).applyMatrix4(v.inv)
    v.up.set(0, 1, -0.25).transformDirection(v.inv)
    v.right.set(1, 0, 0).transformDirection(v.inv)
    v.c.v0.copy(ROOT)
    v.c.v1.copy(ROOT).add(v.p.set(-0.02, 0.42, -0.04))
    v.c.v2.copy(v.end).addScaledVector(v.up, 0.3)
    v.c.v3.copy(v.end)
    const a = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i <= RIB; i++) {
      const t = i / RIB
      v.c.getPoint(t, v.p)
      v.w.set(1, 0, 0).lerp(v.right, t * t * (3 - 2 * t)).normalize().multiplyScalar(0.045)
      a.setXYZ(i * 2, v.p.x - v.w.x, v.p.y - v.w.y, v.p.z - v.w.z)
      a.setXYZ(i * 2 + 1, v.p.x + v.w.x, v.p.y + v.w.y, v.p.z + v.w.z)
    }
    a.needsUpdate = true
    geo.computeVertexNormals()
  })
  return <mesh ref={mesh} geometry={geo} material={m.ribbon} frustumCulled={false} />
}

export type SumoRobotRefs = {
  pan: RefObject<THREE.Group | null>
  tilt: RefObject<THREE.Group | null>
  /** Left and right wheels, to be turned about x. */
  wheels: RefObject<(THREE.Group | null)[]>
}
/** The lens, in the robot's space at rest: height above the floor. */
export const LENS_Y = TOWER_TOP + 0.2

export default function SumoRobot({ pan, tilt, wheels, children }: SumoRobotRefs & { children?: React.ReactNode }) {
  const m = useMemo(() => materials(), [])
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m])
  const geo = useMemo(() => {
    const c = Math.cos(SLOPE)
    const s = Math.sin(SLOPE)
    // The blade: a thick slab leaning back, its foot cut flat on the floor.
    const [fz, len, th] = [0.52, 0.37, 0.07]
    const top: [number, number] = [fz - len * c, 0.004 + len * s]
    const lip: [number, number] = [top[0] - LIP * Math.cos(LIP_TILT), top[1] + LIP * Math.sin(LIP_TILT)]
    return {
      blade: side([[fz, 0.004], top, lip, [top[0] - th * s, top[1] - th * c], [fz - th / s, 0.004]], BLADE_W, 0.004),
      block: side([[0.21, 0.235], [-0.04, 0.535], [-0.15, 0.535], [-0.17, 0.12], [0.12, 0.12]], 0.17, 0.005),
      channel: side([[0.18, 0.225], [-0.065, 0.52], [-0.15, 0.52], [-0.17, 0.1], [0.14, 0.1]], 0.16),
      arm: new THREE.CylinderGeometry(0.046, 0.046, 0.016, 28),
    }
  }, [])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])
  const cam = useRef<THREE.Group>(null)

  const bladeTop: V3 = [0, 0.012 + 0.37 * Math.sin(SLOPE) + (LIP / 2) * Math.sin(LIP_TILT), 0.527 - 0.37 * Math.cos(SLOPE) - (LIP / 2) * Math.cos(LIP_TILT)]
  return (
    <group>
      {/* Blade, and the strip along its top edge. */}
      <mesh geometry={geo.blade} material={m.red} />
      <group position={bladeTop} rotation-x={LIP_TILT}>
        <Strip length={BLADE_W - 0.02} count={16} width={LIP - 0.004} m={m} />
      </group>

      {/* The body: red channel between two black blocks, a strip on the inner edge of each. */}
      <mesh geometry={geo.channel} material={m.red} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={geo.block} material={m.black} position-x={s * 0.15} />
          <group position={[s * 0.098, 0.391, 0.092]} rotation={[SLOPE, 0, 0]}>
            <group rotation-y={Math.PI / 2}>
              <Strip length={0.34} count={5} m={m} />
            </group>
          </group>
          <Gearbox x={s * 0.265} m={m} />
          <group position={[s * 0.445, 0.2, -0.2]}>
            <Wheel m={m} spin={(el) => { wheels.current[s < 0 ? 0 : 1] = el }} />
          </group>
          <Cyl at={[s * 0.3, 0.2, -0.2]} r={0.03} h={0.1} axis="x" m={m.steel} />
          {/* Motor cans, behind the gearboxes. */}
          <Cyl at={[s * 0.13, 0.36, -0.3]} r={0.13} h={0.22} axis="x" m={m.black} seg={36} />
          <Cyl at={[s * 0.235, 0.36, -0.3]} r={0.05} h={0.03} axis="x" m={m.gold} />
          {/* Red posts under the computer. */}
          <Box at={[s * 0.16, 0.57, -0.42]} size={[0.07, 0.12, 0.07]} m={m.red} />
        </group>
      ))}
      <Box at={[0, 0.2, -0.27]} size={[0.44, 0.24, 0.26]} m={m.black} />
      <Box at={[0, 0.51, -0.3]} size={[0.42, 0.02, 0.36]} m={m.black} />
      {/* The power switch, on the right block. */}
      <Cyl at={[0.17, 0.545, -0.1]} r={0.017} h={0.03} m={m.steel} seg={6} />
      <mesh position={[0.17, 0.575, -0.09]} rotation={[0.35, 0, 0]} material={m.steel}>
        <cylinderGeometry args={[0.009, 0.005, 0.05, 12]} />
      </mesh>

      <JetsonNano m={m} />
      <Antenna at={[-0.235, 0.52, -0.52]} rot={[-0.3, 0, 0.5]} m={m} />
      <Antenna at={[0.235, 0.52, -0.52]} rot={[-0.22, 0, -0.2]} m={m} />
      <Wires />
      {/* Battery plug. */}
      <group position={[-0.47, 0.53, -0.645]} rotation={[-0.5, 0, 0.7]}>
        <Cyl at={[0, -0.03, 0]} r={0.017} h={0.07} m={m.white} />
        <Box at={[0, 0.03, 0]} size={[0.05, 0.065, 0.028]} m={m.plug} />
      </group>

      {/* Servo tower: a red shell with the pan servo in its window. */}
      <group position={[0, 0, -0.06]}>
        <Box at={[-0.068, 0.6, 0]} size={[0.034, 0.17, 0.14]} m={m.red} />
        <Box at={[0.068, 0.6, 0]} size={[0.034, 0.17, 0.14]} m={m.red} />
        <Box at={[0, 0.6, -0.05]} size={[0.12, 0.17, 0.04]} m={m.red} />
        <Box at={[0, 0.675, 0]} size={[0.17, 0.022, 0.14]} m={m.red} />
        <Box at={[0, 0.595, 0.018]} size={[0.1, 0.13, 0.085]} m={m.servo} />
        <Cyl at={[0, 0.692, 0]} r={0.034} h={0.012} m={m.white} />
        <group ref={pan} position-y={TOWER_TOP}>
          <Cyl at={[0, 0.02, 0]} r={0.046} h={0.036} m={m.black} />
          <Box at={[0.012, 0.085, 0]} size={[0.07, 0.12, 0.062]} m={m.black} />
          <Box at={[0.055, 0.17, 0]} size={[0.016, 0.1, 0.09]} m={m.black} />
          <group ref={tilt} position-y={0.2}>
            {/* The tilt servo, then the round-ended arm that carries the camera. */}
            <Box at={[0.012, 0.0, -0.012]} size={[0.062, 0.062, 0.12]} m={m.servo} />
            <mesh geometry={geo.arm} material={m.black} rotation={[0, 0, Math.PI / 2]} position={[-0.034, 0, -0.02]} />
            <Cyl at={[-0.044, 0, -0.02]} r={0.011} h={0.008} axis="x" m={m.gold} seg={12} />
            <Box at={[-0.034, 0, 0.022]} size={[0.016, 0.092, 0.075]} m={m.black} />
            <group ref={cam} position={[-0.055, 0.006, 0.066]}>
              <Box at={[0, 0, -0.012]} size={[0.14, 0.13, 0.014]} m={m.black} />
              <Box size={[0.122, 0.118, 0.01]} m={m.board} />
              <Box at={[0, 0.045, 0.008]} size={[0.085, 0.02, 0.012]} m={m.white} />
              {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => (
                <Cyl key={`${i}${j}`} at={[i * 0.05, j * 0.048, 0.008]} r={0.007} h={0.006} axis="z" m={m.gold} seg={10} />
              ))}
              <Box at={[0, -0.006, 0.016]} size={[0.062, 0.062, 0.022]} m={m.black} />
              <Cyl at={[0, -0.006, 0.04]} r={0.029} h={0.03} axis="z" m={m.black} />
              <Cyl at={[0, -0.006, 0.066]} r={0.038} h={0.03} axis="z" m={m.black} seg={32} />
              <mesh position={[0, -0.006, 0.079]} scale={[1, 1, 0.35]}>
                <sphereGeometry args={[0.024, 24, 16]} />
                <meshPhysicalMaterial color="#0b1030" roughness={0.05} metalness={0.2} clearcoat={1} />
              </mesh>
              <group position={[0, -0.006, 0.08]}>{children}</group>
            </group>
          </group>
        </group>
      </group>
      <Ribbon camera={cam} m={m} />
    </group>
  )
}
