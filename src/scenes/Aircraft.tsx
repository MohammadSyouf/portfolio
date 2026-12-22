// A small fixed-wing aircraft with a pusher propeller, built from simple shapes, nose toward +z.
import { useEffect, useMemo, type RefObject } from 'react'
import * as THREE from 'three'

function wing(span: number, root: number, tip: number, sweep: number, thick: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape()
  s.moveTo(0, root / 2)
  s.lineTo(span, root / 2 - sweep)
  s.quadraticCurveTo(span + 0.03, root / 2 - sweep - tip / 2, span, root / 2 - sweep - tip)
  s.lineTo(0, -root / 2)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 2 })
  g.rotateX(Math.PI / 2)
  return g
}

export default function Aircraft({ prop }: { prop: RefObject<THREE.Group | null> }) {
  const geo = useMemo(() => {
    const profile: [number, number][] = [
      [0.001, 0.62], [0.045, 0.6], [0.085, 0.5], [0.105, 0.34], [0.108, 0.1], [0.1, -0.12], [0.07, -0.3], [0.05, -0.36], [0.001, -0.37],
    ]
    const body = new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 28)
    body.rotateX(Math.PI / 2)
    return {
      body,
      main: wing(1.05, 0.3, 0.17, 0.1, 0.022),
      tipMark: wing(0.2, 0.19, 0.17, 0.02, 0.026),
      tail: wing(0.36, 0.17, 0.12, 0.05, 0.014),
      fin: wing(0.27, 0.19, 0.11, 0.09, 0.014),
    }
  }, [])
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo])
  const white = <meshStandardMaterial color="#f1f2f4" roughness={0.42} metalness={0.05} />
  const red = <meshStandardMaterial color="#a3243c" roughness={0.4} metalness={0.05} />
  const dark = <meshStandardMaterial color="#23262e" roughness={0.5} metalness={0.3} />
  return (
    <group>
      <mesh geometry={geo.body}>{white}</mesh>
      {/* Wings, with red tips, and a little dihedral. */}
      {[1, -1].map((side) => (
        <group key={side} scale-x={side} position={[0, 0.075, 0.1]}>
          <group rotation-z={0.05}>
            <mesh geometry={geo.main}>{white}</mesh>
            <mesh geometry={geo.tipMark} position={[0.85, 0.002, -0.035]}>{red}</mesh>
          </group>
          {/* Twin booms to the tail. */}
          <mesh position={[0.3, -0.02, -0.5]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.017, 0.013, 0.95, 10]} />
            {dark}
          </mesh>
          <mesh geometry={geo.fin} position={[0.3, -0.03, -0.92]} rotation-z={Math.PI / 2}>{red}</mesh>
          <mesh geometry={geo.tail} position={[0, 0.225, -0.99]}>{white}</mesh>
        </group>
      ))}
      {/* The camera, under the nose. */}
      <mesh position={[0, -0.1, 0.36]}>
        <sphereGeometry args={[0.052, 20, 16]} />
        {dark}
      </mesh>
      <mesh position={[0, 0.06, -0.37]}>
        <boxGeometry args={[0.02, 0.02, 0.02]} />
        {dark}
      </mesh>
      <group ref={prop} position={[0, 0, -0.395]}>
        <mesh>
          <boxGeometry args={[0.42, 0.028, 0.012]} />
          {dark}
        </mesh>
        <mesh rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.024, 0.024, 0.05, 14]} />
          {dark}
        </mesh>
      </group>
    </group>
  )
}
