// Small working models for the other projects. Each one does what its text says. The
// SUMO robot is modelled from photographs of the real one (SumoRobot.tsx) and the
// firefighter robot from its CAD drawing (FirefighterRobot.tsx, with its
// ControlGlove.tsx). The firefighting multirotor is an illustration of the idea, not a
// copy of the original aircraft, and the page labels it so.
/* oxlint-disable react/immutability -- three.js buffers are written every frame */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import * as THREE from 'three'
import { GroundShadow, Studio, View } from './kit'
import { damp, usePointer } from './pointer'
import type { SceneProps } from './Stage'
import ControlGlove, { type HandPose } from './ControlGlove'
import FirefighterRobot, { type FirefighterPose } from './FirefighterRobot'
import SumoRobot, { LENS_Y } from './SumoRobot'

export type ProjectSceneProps = { id: string }

const Print = () => <meshStandardMaterial color="#eceef1" roughness={0.55} metalness={0.02} />
const Red = () => <meshStandardMaterial color="#a3243c" roughness={0.42} metalness={0.05} />
const Dark = () => <meshStandardMaterial color="#2a2d36" roughness={0.5} metalness={0.25} />
const Steel = () => <meshStandardMaterial color="#8d94a7" roughness={0.32} metalness={0.75} />

type V3 = [number, number, number]
const Box = ({ at, size, rot, children }: { at?: V3; size: V3; rot?: V3; children: ReactNode }) => (
  <mesh position={at} rotation={rot}>
    <boxGeometry args={size} />
    {children}
  </mesh>
)
const Rod = ({ at, r, h, rot, seg = 28, children }: { at?: V3; r: number; h: number; rot?: V3; seg?: number; children: ReactNode }) => (
  <mesh position={at} rotation={rot}>
    <cylinderGeometry args={[r, r, h, seg]} />
    {children}
  </mesh>
)

/** Looks at a fixed point, with a slow sway. */
function Rig({ at, still, sway = 0.12 }: { at: V3; still: boolean; sway?: number }) {
  const base = useRef<THREE.Vector3 | null>(null)
  const look = useMemo(() => new THREE.Vector3(...at), [at])
  useFrame(({ camera, clock }) => {
    base.current ??= camera.position.clone().sub(look)
    camera.position.copy(base.current)
    if (!still) camera.position.applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.sin(clock.elapsedTime * 0.3) * sway)
    camera.position.add(look)
    camera.lookAt(look)
  })
  return null
}

/** Where the pointer's ray meets a horizontal plane, or null when there is no pointer. */
function useFloorPointer(y: number) {
  const pointer = usePointer(1.05)
  const camera = useThree((s) => s.camera)
  const kit = useMemo(() => ({ ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), hit: new THREE.Vector3() }), [y])
  return () => {
    if (!pointer.current.on) return null
    kit.ray.setFromCamera(kit.ndc.set(pointer.current.x, pointer.current.y), camera)
    return kit.ray.ray.intersectPlane(kit.plane, kit.hit)
  }
}

/* ---------- SUMO robot: a two-axis camera follows the opponent; the robot turns after it ---------- */

const NEAR = 0.92 // closest the opponent comes to the robot's centre

function Sumo({ still }: { still: boolean }) {
  const robot = useRef<THREE.Group>(null)
  const pan = useRef<THREE.Group>(null)
  const tilt = useRef<THREE.Group>(null)
  const wheels = useRef<(THREE.Group | null)[]>([])
  const foe = useRef<THREE.Group>(null)
  const cone = useRef<THREE.Mesh>(null)
  const floor = useFloorPointer(0.1)
  const st = useRef({ x: 0.6, z: 1.05, yaw: 0.9, pan: 0, tilt: 0.3 })

  useFrame(({ clock }, delta) => {
    const dt = still ? 1 : Math.min(delta, 0.05)
    const t = still ? 0.9 : clock.elapsedTime
    const v = st.current
    const hit = still ? null : floor()
    // The opponent goes where the pointer is, or wanders around the front; it stays on the
    // ring, clear of the robot.
    const a = 0.45 + 1.1 * Math.sin(t * 0.5)
    let tx = hit ? hit.x : 1.05 * Math.sin(a)
    let tz = hit ? hit.z : 1.05 * Math.cos(a)
    const d = Math.hypot(tx, tz) || 1
    const r = THREE.MathUtils.clamp(d, NEAR, 1.1)
    tx *= r / d
    tz *= r / d
    v.x = damp(v.x, tx, 4, dt)
    v.z = damp(v.z, tz, 4, dt)
    // It slides along the ring rather than through the robot.
    const rr = Math.hypot(v.x, v.z) || 1
    if (rr < NEAR) {
      v.x *= NEAR / rr
      v.z *= NEAR / rr
    }
    if (foe.current) {
      foe.current.position.set(v.x, 0.08, v.z)
      foe.current.rotation.y = Math.atan2(v.x, v.z)
    }
    const want = Math.atan2(v.x, v.z)
    const near = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from))
    // The camera leads, on its two servos; the wheels then turn the robot after it.
    const before = v.yaw
    v.yaw = damp(v.yaw, near(v.yaw, want), 1.4, dt)
    v.pan = damp(v.pan, THREE.MathUtils.clamp(near(0, want - v.yaw), -1.35, 1.35), 9, dt)
    v.tilt = damp(v.tilt, Math.atan2(LENS_Y - 0.15, Math.hypot(v.x, v.z)), 9, dt)
    if (robot.current) robot.current.rotation.y = v.yaw
    if (pan.current) pan.current.rotation.y = v.pan
    if (tilt.current) tilt.current.rotation.x = v.tilt
    wheels.current.forEach((w, i) => w && (w.rotation.x += (i ? -1 : 1) * (v.yaw - before) * 2.2))
    if (cone.current) (cone.current.material as THREE.MeshBasicMaterial).opacity = 0.12 + (still ? 0 : 0.04 * Math.sin(t * 5))
  })

  // The view cone: from the lens forward along +z.
  const coneGeo = useMemo(() => {
    const g = new THREE.ConeGeometry(0.27, 1.15, 4, 1, true)
    g.rotateY(Math.PI / 4)
    g.rotateX(-Math.PI / 2)
    g.translate(0, 0, 0.575)
    return g
  }, [])
  useEffect(() => () => coneGeo.dispose(), [coneGeo])

  return (
    <>
      <Rig at={[0, 0.36, 0.05]} still={still} />
      <GroundShadow size={3.2} opacity={0.4} y={-0.09} />
      {/* The ring: a dark disc with a pale border. */}
      <Rod at={[0, -0.04, 0]} r={1.42} h={0.08} seg={96}><Print /></Rod>
      <Rod at={[0, -0.036, 0]} r={1.3} h={0.08} seg={96}><Dark /></Rod>
      <group ref={robot} position-y={0.005}>
        <SumoRobot pan={pan} tilt={tilt} wheels={wheels}>
          <mesh ref={cone} geometry={coneGeo} renderOrder={3}>
            <meshBasicMaterial color="#e8a0ab" transparent opacity={0.12} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </SumoRobot>
      </group>
      {/* The opponent, with a tracking frame around it. */}
      <group ref={foe}>
        <Box at={[0, 0.06, 0]} size={[0.24, 0.17, 0.22]}><Print /></Box>
        <Box at={[0, 0.165, 0]} size={[0.15, 0.04, 0.15]}><Steel /></Box>
        <Track />
      </group>
    </>
  )
}

/** Corner brackets that always face the viewer. */
function Track() {
  const g = useRef<THREE.LineSegments>(null)
  const geo = useMemo(() => {
    const p: number[] = []
    const a = 0.23
    const l = 0.08
    for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      p.push(x * a, y * a, 0, x * (a - l), y * a, 0, x * a, y * a, 0, x * a, y * (a - l), 0)
    }
    const b = new THREE.BufferGeometry()
    b.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    return b
  }, [])
  useEffect(() => () => geo.dispose(), [geo])
  useFrame(({ camera }) => {
    const o = g.current
    if (!o?.parent) return
    o.quaternion.copy(o.parent.quaternion).invert().multiply(camera.quaternion)
  })
  return (
    <lineSegments ref={g} geometry={geo} position-y={0.09} renderOrder={5}>
      <lineBasicMaterial color="#e8a0ab" depthTest={false} transparent />
    </lineSegments>
  )
}

/* ---------- Firefighting multirotor: throws an extinguisher ball from a distance ---------- */

const MUZZLE = new THREE.Vector3(-0.86, 1.02, 0)
const FIRE = new THREE.Vector3(1.35, 0.06, 0)
const CYCLE = 5.2
const FLIGHT = 1.15
const RISE = 0.42

/** The ball's arc, 0..1. */
function arc(k: number, out: THREE.Vector3) {
  return out.set(
    THREE.MathUtils.lerp(MUZZLE.x, FIRE.x, k),
    THREE.MathUtils.lerp(MUZZLE.y, FIRE.y, k) + 4 * RISE * k * (1 - k),
    THREE.MathUtils.lerp(MUZZLE.z, FIRE.z, k),
  )
}

function Fire({ still }: { still: boolean }) {
  const craft = useRef<THREE.Group>(null)
  const rotors = useRef<(THREE.Group | null)[]>([])
  const ball = useRef<THREE.Mesh>(null)
  const flames = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const cloud = useRef<THREE.Mesh>(null)
  const pointer = usePointer(1.05)
  const lean = useRef({ x: 0, y: 0, kick: 0 })

  const path = useMemo(() => {
    const p: THREE.Vector3[] = []
    for (let i = 0; i <= 40; i++) p.push(arc(i / 40, new THREE.Vector3()))
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), new THREE.LineDashedMaterial({ color: '#8f223a', dashSize: 0.05, gapSize: 0.045 }))
    line.computeLineDistances()
    return line
  }, [])
  useEffect(
    () => () => {
      path.geometry.dispose()
      ;(path.material as THREE.Material).dispose()
    },
    [path],
  )

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05)
    const now = still ? 1.05 : clock.elapsedTime
    const t = now % CYCLE
    const k = (t - 0.6) / FLIGHT // the ball's flight, 0..1
    const after = t - 0.6 - FLIGHT // seconds since it landed
    const v = lean.current
    const px = pointer.current.on && !still ? pointer.current.x : 0
    const py = pointer.current.on && !still ? pointer.current.y : 0
    v.x = damp(v.x, px, 3, dt)
    v.y = damp(v.y, py, 3, dt)
    v.kick = damp(v.kick, k > 0 && k < 0.18 ? 1 : 0, 7, dt)
    if (craft.current) {
      craft.current.position.set(-1.05 - 0.07 * v.kick, 1.2 + (still ? 0 : 0.025 * Math.sin(now * 1.9)), 0)
      craft.current.rotation.set(v.x * 0.16, v.x * 0.2, 0.05 + 0.16 * v.kick + v.y * 0.08)
    }
    if (!still) rotors.current.forEach((r, i) => r && (r.rotation.y += dt * (i % 2 ? 27 : -27)))
    if (ball.current) {
      ball.current.visible = k < 1
      if (k <= 0) ball.current.position.copy(MUZZLE)
      else arc(k, ball.current.position)
      ball.current.rotation.set(0, 0, -Math.max(0, k) * 7)
    }
    // The fire: burning until the ball lands, out for a while, then lit again for the next run.
    const burn = after < 0 ? 1 : after < 2.4 ? Math.max(0, 1 - after * 5) : Math.min(1, (after - 2.4) / 0.8)
    flames.current?.children.forEach((f, i) => {
      const w = 0.86 + 0.14 * Math.sin(now * (7 + i * 1.7) + i * 2)
      f.scale.set(Math.max(0.001, burn), Math.max(0.001, burn * w), Math.max(0.001, burn))
      f.rotation.z = 0.07 * Math.sin(now * (4 + i) + i)
    })
    const puff = after > 0 && after < 1.6 ? after / 1.6 : -1
    if (ring.current && cloud.current) {
      ring.current.visible = cloud.current.visible = puff >= 0
      if (puff >= 0) {
        const e = 1 - Math.pow(1 - puff, 3)
        ring.current.scale.setScalar(0.15 + e * 0.75)
        ;(ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - puff) * 0.8
        cloud.current.scale.set(0.12 + e * 0.52, 0.1 + e * 0.32, 0.12 + e * 0.52)
        ;(cloud.current.material as THREE.MeshStandardMaterial).opacity = (1 - puff) * 0.75
      }
    }
  })

  const flameGeo = useMemo(() => {
    const p = [[0.001, 0], [0.1, 0.03], [0.125, 0.12], [0.08, 0.27], [0.025, 0.4], [0.001, 0.46]].map(([x, y]) => new THREE.Vector2(x, y))
    return new THREE.LatheGeometry(new THREE.SplineCurve(p).getPoints(24), 20)
  }, [])
  useEffect(() => () => flameGeo.dispose(), [flameGeo])

  return (
    <>
      <Rig at={[0.1, 0.66, 0]} still={still} sway={0.16} />
      <group position={[-1.05, 0, 0]}><GroundShadow size={1.9} opacity={0.26} /></group>
      <group position={[FIRE.x, 0, 0]}><GroundShadow size={1.3} opacity={0.42} y={0.002} /></group>
      <group ref={craft}>
        <Rod r={0.17} h={0.05} seg={6}><Dark /></Rod>
        <Rod at={[0, 0.06, 0]} r={0.13} h={0.05} seg={6}><Print /></Rod>
        <Rod at={[-0.03, 0.12, 0]} r={0.045} h={0.03}><Red /></Rod>
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6
          return (
            <group key={i} rotation-y={a}>
              <Rod at={[0.32, 0, 0]} r={0.018} h={0.5} rot={[0, 0, Math.PI / 2]}>{i === 0 || i === 5 ? <Red /> : <Print />}</Rod>
              <Rod at={[0.57, 0.03, 0]} r={0.04} h={0.07}><Dark /></Rod>
              <group position={[0.57, 0.08, 0]}>
                <group ref={(el) => { rotors.current[i] = el }}>
                  <Box size={[0.44, 0.008, 0.032]}><Dark /></Box>
                </group>
                <mesh>
                  <cylinderGeometry args={[0.225, 0.225, 0.002, 36]} />
                  <meshBasicMaterial color="#67697d" transparent opacity={0.13} depthWrite={false} />
                </mesh>
              </group>
            </group>
          )
        })}
        {/* The launch tube, angled toward the fire. */}
        <group position={[0.06, -0.12, 0]} rotation-z={Math.PI / 2 + 0.25}>
          <mesh>
            <cylinderGeometry args={[0.095, 0.095, 0.36, 28, 1, true]} />
            <meshStandardMaterial color="#8d94a7" roughness={0.35} metalness={0.6} side={THREE.DoubleSide} />
          </mesh>
        </group>
        {[1, -1].map((s) => (
          <group key={s}>
            <Rod at={[0, -0.17, s * 0.17]} r={0.012} h={0.3} rot={[s * -0.25, 0, 0]}><Print /></Rod>
            <Rod at={[0, -0.32, s * 0.21]} r={0.012} h={0.42} rot={[0, 0, Math.PI / 2]}><Print /></Rod>
          </group>
        ))}
      </group>
      <primitive object={path} />
      <mesh ref={ball}>
        <sphereGeometry args={[0.078, 28, 20]} />
        <Red />
      </mesh>
      <group position={FIRE}>
        <group ref={flames}>
          <mesh geometry={flameGeo} scale={1}><meshBasicMaterial color="#d0485a" /></mesh>
          <mesh geometry={flameGeo} position={[0.12, 0, 0.05]}><meshBasicMaterial color="#e0734f" /></mesh>
          <mesh geometry={flameGeo} position={[-0.1, 0, 0.09]}><meshBasicMaterial color="#efa765" /></mesh>
        </group>
        {[0.3, 1.4, 2.5].map((a) => (
          <Rod key={a} at={[0, -0.03, 0]} r={0.028} h={0.44} rot={[Math.PI / 2, 0, a]} seg={10}><meshStandardMaterial color="#504f3d" roughness={0.9} /></Rod>
        ))}
        <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}>
          <ringGeometry args={[0.94, 1, 64]} />
          <meshBasicMaterial color="#8f223a" transparent depthWrite={false} />
        </mesh>
        <mesh ref={cloud} visible={false}>
          <sphereGeometry args={[1, 32, 20]} />
          <meshStandardMaterial color="#ffffff" transparent roughness={1} depthWrite={false} />
        </mesh>
      </group>
    </>
  )
}

/* ---------- Firefighter robot: the glove leads, its radio carries the pose, the robot follows ---------- */

const GLOVE: V3 = [0.9, 1.6, -0.94]
const PACKETS = 7
const LINK = 40

/** The radio link: packets on an arc from the glove's module to the robot's, and a ring at each end. */
function RadioLink({ from, to, still }: { from: RefObject<THREE.Group | null>; to: RefObject<THREE.Group | null>; still: boolean }) {
  const packets = useRef<THREE.InstancedMesh>(null)
  const rings = useRef<(THREE.Mesh | null)[]>([])
  const kit = useMemo(() => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINK * 3), 3))
    const mat = new THREE.LineBasicMaterial({ color: '#8f223a', transparent: true, opacity: 0.35 })
    return { geo, line: new THREE.LineSegments(geo, mat), mat, c: new THREE.QuadraticBezierCurve3(), p: new THREE.Vector3(), o: new THREE.Object3D() }
  }, [])
  useEffect(
    () => () => {
      kit.geo.dispose()
      kit.mat.dispose()
    },
    [kit],
  )
  useFrame(({ clock, camera }) => {
    if (!from.current || !to.current) return
    const t = still ? 0.35 : clock.elapsedTime
    const { c, p, o } = kit
    // From antenna tip to antenna tip.
    from.current.localToWorld(c.v0.set(0.07, 0.22, 0))
    to.current.localToWorld(c.v2.set(0.07, 0.22, 0))
    c.v1.copy(c.v0).lerp(c.v2, 0.5)
    c.v1.y += 0.32
    const a = kit.geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < LINK; i++) {
      c.getPoint(i / (LINK - 1), p)
      a.setXYZ(i, p.x, p.y, p.z)
    }
    a.needsUpdate = true
    for (let i = 0; i < PACKETS; i++) {
      const k = (i / PACKETS + t * 0.75) % 1
      c.getPoint(k, o.position)
      o.scale.setScalar(Math.sin(Math.PI * k) * 0.8 + 0.2)
      o.updateMatrix()
      packets.current?.setMatrixAt(i, o.matrix)
    }
    if (packets.current) packets.current.instanceMatrix.needsUpdate = true
    // Two waves leave the glove; one closes on the robot.
    rings.current.forEach((r, i) => {
      if (!r) return
      const k = (t * 0.9 + (i === 1 ? 0.5 : 0)) % 1
      r.position.copy(i < 2 ? c.v0 : c.v2)
      r.quaternion.copy(camera.quaternion)
      r.scale.setScalar(i < 2 ? 0.05 + k * 0.26 : 0.22 - k * 0.17)
      ;(r.material as THREE.MeshBasicMaterial).opacity = (i < 2 ? 1 - k : k) * 0.75
    })
  })
  return (
    <>
      <primitive object={kit.line} frustumCulled={false} />
      <instancedMesh ref={packets} args={[undefined, undefined, PACKETS]} frustumCulled={false}>
        <sphereGeometry args={[0.026, 14, 10]} />
        <meshBasicMaterial color="#8f223a" />
      </instancedMesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { rings.current[i] = el }} renderOrder={5}>
          <ringGeometry args={[0.93, 1, 48]} />
          <meshBasicMaterial color="#8f223a" transparent depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  )
}

function Fighter({ still }: { still: boolean }) {
  const hand = useRef<HandPose>({ yaw: 0.2, pitch: 0.12, roll: 0.1, grip: 0.35 })
  const pose = useRef<FirefighterPose>({ yaw: 0.2, shoulder: 0.09, elbow: 0.2, jaw: 0.25 })
  const tx = useRef<THREE.Group>(null)
  const rx = useRef<THREE.Group>(null)
  const pointer = usePointer(1.05)
  useFrame(({ clock }, delta) => {
    if (still) return
    const dt = Math.min(delta, 0.05)
    const t = clock.elapsedTime
    const on = pointer.current.on
    const x = on ? pointer.current.x : 0.62 * Math.sin(t * 0.5)
    const y = on ? pointer.current.y : 0.7 * Math.sin(t * 0.7 + 1)
    // The hand moves first...
    const h = hand.current
    h.yaw = damp(h.yaw, x * 0.95, 5, dt)
    h.pitch = damp(h.pitch, y * 0.5, 5, dt)
    h.roll = damp(h.roll, -x * 0.3, 5, dt)
    h.grip = damp(h.grip, 0.5 + 0.5 * Math.sin(t * 1.1), 7, dt)
    // ...and the robot takes up the same pose a moment later.
    const p = pose.current
    p.yaw = damp(p.yaw, h.yaw * 1.15, 2.8, dt)
    p.elbow = damp(p.elbow, 0.08 + h.pitch * 0.85, 2.8, dt)
    p.shoulder = damp(p.shoulder, 0.12 - h.pitch * 0.28, 2.8, dt)
    p.jaw = damp(p.jaw, 0.42 * (1 - h.grip) - 0.04, 5, dt)
  })
  return (
    <>
      <Rig at={[0.24, 0.98, -0.12]} still={still} sway={0.08} />
      <GroundShadow size={2.7} opacity={0.5} />
      <FirefighterRobot pose={pose} receiver={rx} />
      <group position={GLOVE} scale={1.08}>
        <ControlGlove hand={hand} antenna={tx} />
      </group>
      <RadioLink from={tx} to={rx} still={still} />
    </>
  )
}

const CAMERA: Record<string, V3> = {
  sumo: [1.55, 1.85, 4.15],
  firefighting: [0.9, 1.9, 5.7],
  firefighter: [4.05, 2.55, 3.45],
}

export default function ProjectScene({ id, ...props }: SceneProps & ProjectSceneProps) {
  return (
    <View {...props} fov={30} position={CAMERA[id] ?? CAMERA.sumo}>
      <Studio />
      {id === 'sumo' && <Sumo still={props.still} />}
      {id === 'firefighting' && <Fire still={props.still} />}
      {id === 'firefighter' && <Fighter still={props.still} />}
    </View>
  )
}
