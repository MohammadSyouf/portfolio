// WP-05: the navigation satellites over Amman. The globe is drawn as points on
// land; the satellites run on six orbital planes like the GPS constellation (radii
// not to scale), and a line links Amman to each one above its horizon.
/* oxlint-disable react/immutability -- three.js uniforms and buffers are written every frame */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { person } from '../content'
import land from '../generated/land.json'
import { View } from './kit'
import { damp, usePointer } from './pointer'
import type { SceneProps } from './Stage'

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const PLANES = 6
const PER_PLANE = 4
const SATS = PLANES * PER_PLANE
const ORBIT = 1.72
const INCLINATION = (55 * Math.PI) / 180
const MASK = Math.sin((12 * Math.PI) / 180) // satellites lower than 12 degrees are not used

/** Unit vector for a latitude and longitude in degrees (y is north). */
function geo(lat: number, lon: number): THREE.Vector3 {
  const a = (lat * Math.PI) / 180
  const o = (lon * Math.PI) / 180
  return new THREE.Vector3(Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o))
}

const dotVert = /* glsl */ `
  uniform float uDpr, uOn;
  varying float vF;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * position);
    float f = dot(n, normalize(-mv.xyz));
    vF = smoothstep(-0.02, 0.55, f);
    gl_PointSize = uDpr * 2.5 * (0.55 + 0.6 * vF) * uOn;
    gl_Position = projectionMatrix * mv;
  }
`
const dotFrag = /* glsl */ `
  precision highp float;
  uniform vec3 uA, uB;
  varying float vF;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(mix(uA, uB, vF), (0.2 + 0.8 * vF) * (1.0 - smoothstep(0.7, 1.0, d)));
    #include <colorspace_fragment>
  }
`
const rimVert = /* glsl */ `
  varying vec3 vN, vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`
const rimFrag = /* glsl */ `
  precision highp float;
  uniform vec3 uBase, uRim;
  varying vec3 vN, vV;
  void main() {
    float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
    gl_FragColor = vec4(mix(uBase, uRim, 0.5 * pow(f, 3.0)), 1.0);
    #include <colorspace_fragment>
  }
`

function Globe({ still }: { still: boolean }) {
  const gl = useThree((s) => s.gl)
  const pointer = usePointer(1.6)
  const globe = useRef<THREE.Group>(null)
  const sats = useRef<THREE.InstancedMesh>(null)
  const pulse = useRef<THREE.Mesh>(null)
  const start = useRef(-1)
  const tilt = useRef({ x: 0, y: 0 })

  const home = useMemo(() => geo(person.coords.lat, person.coords.lon), [])
  const m = useMemo(() => {
    const bits = Uint8Array.from(atob(land.bits), (c) => c.charCodeAt(0))
    const pts: number[] = []
    for (let i = 0; i < land.count; i++) {
      if (!(bits[i >> 3] & (1 << (i & 7)))) continue
      const y = 1 - (2 * (i + 0.5)) / land.count
      const r = Math.sqrt(1 - y * y)
      const lon = i * GOLDEN
      pts.push(r * Math.sin(lon) * 1.002, y * 1.002, r * Math.cos(lon) * 1.002)
    }
    const dots = new THREE.BufferGeometry()
    dots.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    const c = (v: string) => ({ value: new THREE.Color(v) })
    const dotMat = new THREE.ShaderMaterial({
      vertexShader: dotVert,
      fragmentShader: dotFrag,
      transparent: true,
      depthWrite: false,
      uniforms: { uDpr: { value: 1 }, uOn: { value: 1 }, uA: c('#484959'), uB: c('#dfe1e6') },
    })
    const rimMat = new THREE.ShaderMaterial({
      vertexShader: rimVert,
      fragmentShader: rimFrag,
      uniforms: { uBase: c('#1c1f26'), uRim: c('#8d94a7') },
    })
    // One circle per orbital plane.
    const ring: number[] = []
    for (let p = 0; p < PLANES; p++) {
      for (let i = 0; i < 128; i++) {
        for (const k of [i, i + 1]) {
          const v = orbit(p, (k / 128) * Math.PI * 2)
          ring.push(v.x, v.y, v.z)
        }
      }
    }
    const rings = new THREE.BufferGeometry()
    rings.setAttribute('position', new THREE.Float32BufferAttribute(ring, 3))
    const ringMat = new THREE.LineBasicMaterial({ color: '#8d94a7', transparent: true, opacity: 0.2 })
    // A satellite: a body between two solar panels.
    const parts = [new THREE.BoxGeometry(0.03, 0.03, 0.034), new THREE.BoxGeometry(0.058, 0.024, 0.004), new THREE.BoxGeometry(0.058, 0.024, 0.004)]
    parts[1].translate(0.052, 0, 0)
    parts[2].translate(-0.052, 0, 0)
    const satellite = mergeGeometries(parts)
    parts.forEach((b) => b.dispose())
    const links = new THREE.BufferGeometry()
    links.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SATS * 6), 3))
    links.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SATS * 8), 4))
    const linkMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
    return { satellite, dots, dotMat, rimMat, rings, ringMat, links, linkMat }
  }, [])
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m])

  const tmp = useMemo(() => ({ o: new THREE.Object3D(), v: new THREE.Vector3(), c: new THREE.Color(), lit: new Float32Array(SATS) }), [])

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05)
    const now = clock.elapsedTime
    if (start.current < 0) start.current = now
    const t = still ? 12 : now - start.current
    m.dotMat.uniforms.uDpr.value = gl.getPixelRatio()

    // The globe turns in from the west and settles with Amman toward the viewer.
    const arrive = 1 - Math.pow(1 - Math.min(1, t / 2.6), 4)
    const px = pointer.current.on && !still ? pointer.current.x : 0
    const py = pointer.current.on && !still ? pointer.current.y : 0
    tilt.current.x = damp(tilt.current.x, px, 2.5, dt)
    tilt.current.y = damp(tilt.current.y, py, 2.5, dt)
    const g = globe.current
    if (g) {
      const lon = (person.coords.lon * Math.PI) / 180
      g.rotation.y = -lon - 0.3 - (1 - arrive) * 2.4 + 0.1 * Math.sin(t * 0.2) + tilt.current.x * 0.35
      g.rotation.x = 0.3 - tilt.current.y * 0.2
    }

    // Satellites, and a link to each one Amman can see.
    const inst = sats.current
    const pos = m.links.attributes.position as THREE.BufferAttribute
    const col = m.links.attributes.color as THREE.BufferAttribute
    const locked = still ? 1 : THREE.MathUtils.smoothstep(t, 2.2, 3)
    for (let i = 0; i < SATS; i++) {
      const p = Math.floor(i / PER_PLANE)
      const v = orbit(p, ((i % PER_PLANE) / PER_PLANE) * Math.PI * 2 + p * 0.7 + t * 0.075, tmp.v)
      tmp.o.position.copy(v)
      tmp.o.lookAt(0, 0, 0)
      // Elevation of the satellite above Amman's horizon.
      const dx = v.x - home.x
      const dy = v.y - home.y
      const dz = v.z - home.z
      const sinEl = (dx * home.x + dy * home.y + dz * home.z) / Math.hypot(dx, dy, dz)
      const seen = sinEl > MASK && t > 2.2 + (i % 7) * 0.16 ? 1 : 0
      tmp.lit[i] = still ? seen : damp(tmp.lit[i], seen, 5, dt)
      const lit = tmp.lit[i]
      tmp.o.scale.setScalar(1 + 0.35 * lit)
      tmp.o.updateMatrix()
      inst?.setMatrixAt(i, tmp.o.matrix)
      inst?.setColorAt(i, tmp.c.set('#8d94a7').lerp(LIT, lit))
      // The line reaches up from the ground as the satellite is acquired.
      pos.setXYZ(i * 2, home.x * 1.004, home.y * 1.004, home.z * 1.004)
      pos.setXYZ(i * 2 + 1, home.x + dx * lit, home.y + dy * lit, home.z + dz * lit)
      col.setXYZW(i * 2, LINK.r, LINK.g, LINK.b, 0.95 * lit)
      col.setXYZW(i * 2 + 1, LINK.r, LINK.g, LINK.b, 0.4 * lit)
    }
    pos.needsUpdate = true
    col.needsUpdate = true
    if (inst) {
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    }
    if (pulse.current) {
      const k = still ? 0.4 : (t * 0.5) % 1
      pulse.current.scale.setScalar(0.4 + k * 1.6)
      ;(pulse.current.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9 * locked
    }
  })

  const facing = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), home), [home])
  return (
    <group ref={globe}>
      <mesh material={m.rimMat}>
        <sphereGeometry args={[0.995, 64, 48]} />
      </mesh>
      <points geometry={m.dots} material={m.dotMat} />
      <lineSegments geometry={m.rings} material={m.ringMat} />
      <lineSegments geometry={m.links} material={m.linkMat} frustumCulled={false} />
      <instancedMesh ref={sats} args={[m.satellite, undefined, SATS]} frustumCulled={false}>
        <meshBasicMaterial />
      </instancedMesh>
      <group position={home.clone().multiplyScalar(1.006)} quaternion={facing}>
        <mesh>
          <circleGeometry args={[0.022, 24]} />
          <meshBasicMaterial color="#d0485a" />
        </mesh>
        <mesh ref={pulse}>
          <ringGeometry args={[0.062, 0.07, 48]} />
          <meshBasicMaterial color="#d0485a" transparent depthWrite={false} />
        </mesh>
      </group>
    </group>
  )
}

const LIT = new THREE.Color('#ffffff')
const LINK = new THREE.Color('#d0485a')

function orbit(plane: number, angle: number, out = new THREE.Vector3()): THREE.Vector3 {
  const node = (plane / PLANES) * Math.PI * 2
  const x = Math.cos(angle)
  const y = Math.sin(angle) * Math.sin(INCLINATION)
  const z = Math.sin(angle) * Math.cos(INCLINATION)
  return out.set((x * Math.cos(node) + z * Math.sin(node)) * ORBIT, y * ORBIT, (-x * Math.sin(node) + z * Math.cos(node)) * ORBIT)
}

export default function GlobeScene(props: SceneProps) {
  return (
    <View {...props} fov={30} position={[0, 0, 6.9]}>
      <Globe still={props.still} />
    </View>
  )
}
