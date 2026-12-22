// The glove that drives the firefighter robot: an IMU on the back of the hand reads its
// tilt, potentiometers read how far the fingers are bent, and an nRF module sends both.
// The glove itself is drawn from a description, not from a photo or a drawing.
// At rest the hand is flat, palm down, fingers toward +z, as the robot's arm points.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { Box, Cyl, NrfModule, type V3 } from './parts'

/** Hand pose: yaw and pitch in radians, roll in radians, and grip from 0 (open) to 1 (closed). */
export type HandPose = { yaw: number; pitch: number; roll: number; grip: number }

function materials() {
  const std = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  return {
    cloth: std('#6a6d7c', 0.85),
    pad: std('#3b3d47', 0.9),
    strap: std('#a2541f', 0.7),
    board: std('#1c57b8', 0.45, 0.05),
    nano: std('#174a86', 0.45, 0.05),
    black: std('#111216', 0.42, 0.15),
    steel: std('#c2c5cb', 0.3, 0.8),
    gold: std('#c99a3a', 0.35, 0.8),
    pot: std('#3f78d6', 0.4),
    knob: std('#eceef1', 0.4),
    battery: std('#c3c5c9', 0.4, 0.3),
  }
}
type Mats = ReturnType<typeof materials>

type FingerSpec = { x: number; z: number; r: number; len: [number, number, number]; pot: boolean }
const FINGERS: FingerSpec[] = [
  { x: 0.135, z: 0.2, r: 0.043, len: [0.15, 0.1, 0.075], pot: true },
  { x: 0.045, z: 0.22, r: 0.045, len: [0.17, 0.115, 0.08], pot: true },
  { x: -0.045, z: 0.21, r: 0.043, len: [0.155, 0.105, 0.075], pot: true },
  { x: -0.13, z: 0.18, r: 0.037, len: [0.12, 0.08, 0.065], pot: true },
]

/** A finger segment along +z from the origin. */
const Bone = ({ r, len, m }: { r: number; len: number; m: THREE.Material }) => (
  <mesh position-z={len / 2} rotation-x={Math.PI / 2} material={m}>
    <capsuleGeometry args={[r, len, 6, 18]} />
  </mesh>
)

/** A potentiometer: a round can with its knob, axle along x. */
const Pot = ({ at, m }: { at: V3; m: Mats }) => (
  <group position={at}>
    <Cyl r={0.032} h={0.028} axis="x" m={m.pot} />
    <Cyl at={[0.02, 0, 0]} r={0.016} h={0.02} axis="x" m={m.knob} seg={16} />
    <Box at={[0, -0.03, 0]} size={[0.022, 0.026, 0.03]} m={m.black} />
  </group>
)

export default function ControlGlove({ hand, antenna }: { hand: RefObject<HandPose>; antenna: RefObject<THREE.Group | null> }) {
  const m = useMemo(() => materials(), [])
  const geo = useMemo(() => {
    const curve = (pts: V3[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 20, 0.006, 6)
    return {
      palm: new RoundedBoxGeometry(0.38, 0.13, 0.4, 5, 0.062),
      back: new RoundedBoxGeometry(0.3, 0.03, 0.3, 3, 0.012),
      // One lead from each potentiometer back to the controller.
      leads: FINGERS.map((f, i) => curve([[f.x, 0.1, f.z - 0.02], [f.x * 0.95, 0.125, f.z - 0.1], [f.x * 0.6, 0.12, -0.06], [(i - 1.5) * 0.025, 0.105, -0.2]])),
    }
  }, [])
  useEffect(
    () => () => {
      Object.values(m).forEach((x) => x.dispose())
      geo.palm.dispose()
      geo.back.dispose()
      geo.leads.forEach((g) => g.dispose())
    },
    [m, geo],
  )

  const root = useRef<THREE.Group>(null)
  const joints = useRef<(THREE.Group | null)[][]>(FINGERS.map(() => []))
  const levers = useRef<(THREE.Group | null)[]>([])
  const thumb = useRef<(THREE.Group | null)[]>([])
  useFrame(() => {
    const h = hand.current
    root.current?.rotation.set(-h.pitch, h.yaw, h.roll, 'YXZ')
    joints.current.forEach((f, i) => {
      // The knuckle bends least and the middle joint most; the little finger closes a bit more.
      const k = h.grip * (1 + i * 0.05)
      ;[0.12 + k * 0.75, 0.16 + k * 1.05, 0.1 + k * 0.6].forEach((a, j) => {
        const g = f[j]
        if (g) g.rotation.x = a
      })
      const l = levers.current[i]
      if (l) l.rotation.x = 0.12 + k * 0.75
    })
    if (thumb.current[0]) thumb.current[0].rotation.set(0.25 + h.grip * 0.5, 0.85 - h.grip * 0.55, 0)
    if (thumb.current[1]) thumb.current[1].rotation.set(h.grip * 0.25, -0.35 - h.grip * 0.5, 0)
  })

  return (
    <group ref={root}>
      <mesh geometry={geo.palm} material={m.cloth} />
      {/* Cuff and forearm. */}
      <group scale={[1.22, 0.86, 1]}>
        <Cyl at={[0, 0, -0.27]} r={0.125} h={0.2} axis="z" m={m.cloth} seg={36} />
        <Cyl at={[0, 0, -0.3]} r={0.133} h={0.07} axis="z" m={m.strap} seg={36} />
        <Cyl at={[0, 0, -0.42]} r={0.138} h={0.13} axis="z" m={m.pad} seg={36} />
      </group>

      {FINGERS.map((f, i) => (
        <group key={f.x} position={[f.x, 0.012, f.z - 0.02]}>
          <group ref={(el) => { joints.current[i][0] = el }}>
            <Bone r={f.r} len={f.len[0]} m={m.cloth} />
            <group position-z={f.len[0]} ref={(el) => { joints.current[i][1] = el }}>
              <Bone r={f.r * 0.94} len={f.len[1]} m={m.cloth} />
              <group position-z={f.len[1]} ref={(el) => { joints.current[i][2] = el }}>
                <Bone r={f.r * 0.88} len={f.len[2]} m={m.pad} />
              </group>
            </group>
          </group>
          {f.pot && (
            <>
              <Pot at={[0, 0.088, 0]} m={m} />
              {/* The lever that the finger turns. */}
              <group position={[0.024, 0.088, 0]} ref={(el) => { levers.current[i] = el }}>
                <Box at={[0, 0, 0.06]} size={[0.008, 0.014, 0.13]} m={m.steel} />
                <Cyl at={[-0.01, -0.02, 0.12]} r={0.005} h={0.05} m={m.steel} seg={8} />
              </group>
            </>
          )}
        </group>
      ))}
      <group position={[0.165, -0.01, -0.03]} ref={(el) => { thumb.current[0] = el }}>
        <Bone r={0.05} len={0.15} m={m.cloth} />
        <group position-z={0.15} ref={(el) => { thumb.current[1] = el }}>
          <Bone r={0.044} len={0.1} m={m.pad} />
        </group>
      </group>

      {/* Electronics on the back of the hand: the IMU in front, the controller behind, the radio on the cuff. */}
      <mesh geometry={geo.back} material={m.pad} position={[0, 0.07, -0.02]} />
      <group position={[0.02, 0.095, 0.06]}>
        <Box size={[0.13, 0.012, 0.1]} m={m.board} />
        <Box at={[0, 0.012, 0]} size={[0.034, 0.014, 0.034]} m={m.black} />
        <Box at={[0, 0.008, -0.042]} size={[0.12, 0.012, 0.012]} m={m.gold} />
        <Axes />
      </group>
      <group position={[0, 0.095, -0.1]}>
        <Box size={[0.22, 0.012, 0.09]} m={m.nano} />
        <Box at={[0.01, 0.012, 0]} size={[0.045, 0.012, 0.045]} m={m.black} />
        <Box at={[0.105, 0.014, 0]} size={[0.034, 0.018, 0.04]} m={m.steel} />
      </group>
      <Box at={[0, 0.135, -0.42]} size={[0.17, 0.05, 0.1]} m={m.battery} />
      <group position={[-0.02, 0.135, -0.27]} ref={antenna}>
        <NrfModule black={m.black} gold={m.gold} steel={m.steel} />
      </group>
      {geo.leads.map((g, i) => (
        <mesh key={i} geometry={g} material={i % 2 ? m.strap : m.board} />
      ))}
    </group>
  )
}

/** The IMU's three axes, so the hand's tilt can be read. */
function Axes() {
  const rods: { rot: V3; color: string }[] = [
    { rot: [Math.PI / 2, 0, 0], color: '#d0485a' },
    { rot: [0, 0, -Math.PI / 2], color: '#504f3d' },
    { rot: [0, 0, 0], color: '#2459c9' },
  ]
  return rods.map((a) => (
    <group key={a.color} position-y={0.02} rotation={a.rot}>
      <mesh position-y={0.12}>
        <cylinderGeometry args={[0.006, 0.006, 0.24, 8]} />
        <meshBasicMaterial color={a.color} />
      </mesh>
      <mesh position-y={0.26}>
        <coneGeometry args={[0.018, 0.05, 12]} />
        <meshBasicMaterial color={a.color} />
      </mesh>
    </group>
  ))
}
