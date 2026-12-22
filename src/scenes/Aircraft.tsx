// A fixed-wing survey UAV: twin booms, a pusher propeller and a stabilised camera under the
// nose. A generic type, not a copy of a particular aircraft. Everything is lofted in code:
// real aerofoil sections for the wings, tail and blades, and a drawn paint scheme with panel
// lines, control surfaces and hatches. Nose toward +z, about 2.5 units from tip to tip.
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Box, Cyl } from './parts'

/** Where the camera looks: pan about the vertical and tilt below the horizon, radians. */
export type CameraAim = { pan: number; tilt: number }

/* ---------- lofting ---------- */

const HALF = 22 // points along each side of an aerofoil

/** NACA-style section: chord fraction c (0 leading edge) -> height, upper or lower side. */
function foil(c: number, thick: number, camber: number, upper: boolean): number {
  const t = 5 * thick * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
  const p = 0.4
  const m = camber * (c < p ? (2 * p * c - c * c) / (p * p) : (1 - 2 * p + 2 * p * c - c * c) / ((1 - p) * (1 - p)))
  return m + (upper ? t : -t)
}

/** One rib: where its leading edge is, its chord, its nose-up twist, and the lean of the span there. */
type Rib = { x: number; y: number; z: number; chord: number; twist?: number; lean?: number; thick?: number }

/** A wing, fin or blade through its ribs. u runs along the span, v round the section (0.5 = leading edge). */
function loft(ribs: Rib[], camber: number, steps = 40): THREE.BufferGeometry {
  const n = HALF * 2 + 1
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const at = (k: keyof Rib, f: number, d: number) => {
    // Catmull-Rom through the ribs, so tips and winglets blend.
    const i = Math.min(ribs.length - 2, Math.floor(f))
    const t = f - i
    const g = (j: number) => ribs[Math.max(0, Math.min(ribs.length - 1, j))][k] ?? d
    const [a, b, c, e] = [g(i - 1), g(i), g(i + 1), g(i + 2)]
    return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t)
  }
  for (let s = 0; s <= steps; s++) {
    const f = (s / steps) * (ribs.length - 1)
    const [x, y, z, chord] = [at('x', f, 0), at('y', f, 0), at('z', f, 0), at('chord', f, 0)]
    const [twist, lean, thick] = [at('twist', f, 0), at('lean', f, 0), at('thick', f, 0.12)]
    for (let i = 0; i < n; i++) {
      const upper = i <= HALF
      const c = upper ? (1 + Math.cos((i / HALF) * Math.PI)) / 2 : (1 - Math.cos(((i - HALF) / HALF) * Math.PI)) / 2
      const h = foil(c, thick, camber, upper) * chord
      // Rotate about the quarter chord for the twist, then lean the section with the span.
      const back = (c - 0.25) * chord
      const zz = -back * Math.cos(twist) - h * Math.sin(twist)
      const hh = h * Math.cos(twist) - back * Math.sin(twist)
      pos.push(x - hh * Math.sin(lean), y + hh * Math.cos(lean), z - 0.25 * chord + zz)
      uv.push(s / steps, upper ? 0.5 * (1 - c) : 0.5 + 0.5 * c)
      if (s < steps && i < n - 1) {
        const a = s * n + i
        idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1)
      }
    }
  }
  // Close the tip.
  const last = steps * n
  for (let i = 0; i < HALF; i++) idx.push(last + i, last + n - 1 - i, last + i + 1, last + i + 1, last + n - 1 - i, last + n - 2 - i)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The fuselage: rounded-box sections along z. u from nose to tail, v round it from the belly. */
function hull(sections: { z: number; w: number; h: number; y: number; sq: number }[]): THREE.BufferGeometry {
  const curve = (k: 'z' | 'w' | 'h' | 'y' | 'sq') => {
    const c = new THREE.CatmullRomCurve3(sections.map((s, i) => new THREE.Vector3(i, s[k], 0)), false, 'catmullrom', 0.5)
    return (f: number) => c.getPoint(f).y
  }
  const [z, w, h, y, sq] = [curve('z'), curve('w'), curve('h'), curve('y'), curve('sq')]
  const [nu, nv] = [84, 56]
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= nu; i++) {
    const f = i / nu
    for (let j = 0; j <= nv; j++) {
      const a = (j / nv) * Math.PI * 2 - Math.PI / 2
      const e = 2 / sq(f)
      const [c, s] = [Math.cos(a), Math.sin(a)]
      pos.push(Math.sign(c) * Math.abs(c) ** e * Math.max(0, w(f)), y(f) + Math.sign(s) * Math.abs(s) ** e * Math.max(0, h(f)), z(f))
      uv.push(f, j / nv)
      if (i < nu && j < nv) {
        const k = i * (nv + 1) + j
        idx.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/* ---------- paint ---------- */

const WHITE = '#cfd3d9'
const RED = '#9c2138'

function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, x: (u: number) => number, y: (v: number) => number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = WHITE
  g.fillRect(0, 0, w, h)
  g.lineJoin = 'round'
  draw(g, (u) => u * w, (v) => (1 - v) * h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
const SEAM = 'rgba(30,33,42,0.8)'
const FAINT = 'rgba(30,33,42,0.38)'

/** Wing skin: tip colour, flap and aileron with their gaps, spar and rib lines, fasteners. */
const wingPaint = () =>
  paint(2048, 1024, (g, x, y) => {
    for (const low of [false, true]) {
      const v = (c: number) => (low ? 0.5 + 0.5 * c : 0.5 * (1 - c))
      const box = (u0: number, u1: number, c0: number, c1: number) => [x(u0), Math.min(y(v(c0)), y(v(c1))), x(u1) - x(u0), Math.abs(y(v(c1)) - y(v(c0)))] as const
      if (low) {
        g.fillStyle = '#b9bec7'
        g.fillRect(...box(0, 0.8, 0.05, 1))
      }
      g.fillStyle = RED
      g.fillRect(...box(0.8, 1, 0, 1))
      g.fillStyle = 'rgba(35,38,46,0.9)'
      g.fillRect(...box(0.785, 0.793, 0, 1))
      // A de-icing strip on the leading edge.
      g.fillStyle = 'rgba(70,74,86,0.35)'
      g.fillRect(...box(0.1, 0.785, 0, 0.035))
      for (const [a, b] of [[0.14, 0.44], [0.46, 0.77]]) {
        g.fillStyle = 'rgba(120,126,142,0.14)'
        g.fillRect(...box(a, b, 0.73, 1))
        g.strokeStyle = SEAM
        g.lineWidth = 6
        g.strokeRect(...box(a, b, 0.73, 1.02))
      }
      g.strokeStyle = FAINT
      g.lineWidth = 2.5
      for (const c of [0.27, 0.6]) {
        g.beginPath()
        g.moveTo(x(0.02), y(v(c)))
        g.lineTo(x(0.785), y(v(c)))
        g.stroke()
      }
      for (const u of [0.14, 0.3, 0.45, 0.62]) {
        g.beginPath()
        g.moveTo(x(u), y(v(0.03)))
        g.lineTo(x(u), y(v(0.73)))
        g.stroke()
      }
      g.fillStyle = 'rgba(38,42,52,0.32)'
      for (let u = 0.03; u < 0.78; u += 0.0125) for (const c of [0.285, 0.585]) g.fillRect(x(u), y(v(c)) - 2, 3.5, 3.5)
    }
  })

/** Fuselage skin: a red line along each side, nose cone, hatches, vents and seams. */
const hullPaint = () =>
  paint(2048, 1024, (g, x, y) => {
    g.fillStyle = '#b4b9c3'
    g.fillRect(x(0), y(0.16), x(1), y(0) - y(0.16))
    g.fillRect(x(0), y(1), x(1), y(0.84) - y(1))
    for (const side of [0.25, 0.75]) {
      const up = side < 0.5 ? 1 : -1
      g.fillStyle = RED
      g.beginPath()
      g.moveTo(x(0.12), y(side))
      g.lineTo(x(0.98), y(side + up * 0.045))
      g.lineTo(x(0.98), y(side - up * 0.015))
      g.closePath()
      g.fill()
      // Cooling vents.
      g.fillStyle = 'rgba(24,26,32,0.85)'
      for (let i = 0; i < 5; i++) g.fillRect(x(0.77 + i * 0.022), y(side + up * 0.105) - 26, 16, 52)
      // Service panel.
      g.strokeStyle = SEAM
      g.lineWidth = 3
      g.strokeRect(x(0.4), y(side - up * 0.05) - 34, x(0.12), 68)
      g.fillStyle = SEAM
      for (const [a, b] of [[0.408, -26], [0.408, 26], [0.512, -26], [0.512, 26]]) g.fillRect(x(a) - 3, y(side - up * 0.05) + b - 3, 6, 6)
    }
    g.strokeStyle = SEAM
    g.lineWidth = 4
    for (const u of [0.155, 0.74]) {
      g.beginPath()
      g.moveTo(x(u), 0)
      g.lineTo(x(u), 1024)
      g.stroke()
    }
    // The payload hatch on top.
    g.strokeRect(x(0.21), y(0.59), x(0.17), y(0.41) - y(0.59))
    g.fillStyle = 'rgba(24,26,32,0.8)'
    g.fillRect(x(0.36), y(0.51), 20, y(0.49) - y(0.51))
  })

const finPaint = () =>
  paint(512, 512, (g, x, y) => {
    g.fillStyle = RED
    g.fillRect(0, 0, 512, 512)
    for (const low of [false, true]) {
      const v = (c: number) => (low ? 0.5 + 0.5 * c : 0.5 * (1 - c))
      g.strokeStyle = 'rgba(20,10,14,0.7)'
      g.lineWidth = 5
      g.beginPath()
      g.moveTo(x(0.1), y(v(1)))
      g.lineTo(x(0.1), y(v(0.66)))
      g.lineTo(x(0.9), y(v(0.66)))
      g.lineTo(x(0.9), y(v(1)))
      g.stroke()
    }
  })

const tailPaint = () =>
  paint(1024, 512, (g, x, y) => {
    for (const low of [false, true]) {
      const v = (c: number) => (low ? 0.5 + 0.5 * c : 0.5 * (1 - c))
      g.strokeStyle = SEAM
      g.lineWidth = 5
      g.beginPath()
      g.moveTo(x(0.08), y(v(1)))
      g.lineTo(x(0.08), y(v(0.65)))
      g.lineTo(x(0.92), y(v(0.65)))
      g.lineTo(x(0.92), y(v(1)))
      g.stroke()
    }
  })

function materials() {
  const map = { wing: wingPaint(), hull: hullPaint(), fin: finPaint(), tail: tailPaint() }
  const skin = (t: THREE.Texture) => new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22, side: THREE.DoubleSide })
  const std = (color: string, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  return {
    map,
    wing: skin(map.wing),
    hull: skin(map.hull),
    fin: skin(map.fin),
    tail: skin(map.tail),
    plain: new THREE.MeshPhysicalMaterial({ color: WHITE, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.22 }),
    carbon: new THREE.MeshPhysicalMaterial({ color: '#1b1d22', roughness: 0.5, metalness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.25 }),
    black: std('#15161a', 0.55, 0.15),
    grey: std('#5b606c', 0.42, 0.55),
    alu: std('#c4c8ce', 0.28, 0.85),
    shell: new THREE.MeshPhysicalMaterial({ color: '#2b2e36', roughness: 0.34, metalness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0a1230', roughness: 0.03, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2 }),
    thermal: new THREE.MeshPhysicalMaterial({ color: '#5a2a1c', roughness: 0.08, metalness: 0.75, clearcoat: 1, envMapIntensity: 1.8 }),
    red: new THREE.MeshBasicMaterial({ color: '#ff3b30' }),
    green: new THREE.MeshBasicMaterial({ color: '#2fd06a' }),
    disc: new THREE.MeshBasicMaterial({ color: '#2a2d36', transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }),
  }
}
type Mats = ReturnType<typeof materials>

/* ---------- the camera ---------- */

/** A two-axis gimbal: damped mount, a fork that pans, and a ball that tilts, with a day and a thermal lens. */
function Gimbal({ aim, eye, m }: { aim?: RefObject<CameraAim>; eye?: RefObject<THREE.Group | null>; m: Mats }) {
  const fork = useRef<THREE.Group>(null)
  const ball = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    // With no target it searches slowly ahead and below.
    if (fork.current) fork.current.rotation.y = (aim?.current.pan ?? 0) + 0.3 * Math.sin(t * 0.37)
    if (ball.current) ball.current.rotation.x = (aim?.current.tilt ?? 0.55) + 0.1 * Math.sin(t * 0.53 + 1)
  })
  return (
    <group position={[0, -0.098, 0.36]}>
      <Cyl r={0.058} h={0.012} m={m.grey} seg={36} />
      {[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => (
        <mesh key={`${a}${b}`} position={[a * 0.036, -0.013, b * 0.036]} material={m.black}>
          <sphereGeometry args={[0.009, 12, 10]} />
        </mesh>
      ))}
      <Cyl at={[0, -0.024, 0]} r={0.052} h={0.01} m={m.black} seg={36} />
      <group ref={fork} position-y={-0.03}>
        <Cyl at={[0, -0.01, 0]} r={0.041} h={0.026} m={m.shell} seg={36} />
        <Cyl at={[0, -0.0, 0]} r={0.0425} h={0.004} m={m.alu} seg={36} />
        <mesh position={[0, -0.03, -0.006]} material={m.shell}>
          <boxGeometry args={[0.172, 0.018, 0.05]} />
        </mesh>
        {[1, -1].map((s) => (
          <group key={s} position={[s * 0.08, -0.066, -0.004]}>
            <mesh material={m.shell}>
              <boxGeometry args={[0.014, 0.076, 0.046]} />
            </mesh>
            <Cyl at={[0, -0.036, 0.0]} r={0.027} h={0.016} axis="x" m={m.shell} seg={32} />
            <Cyl at={[s * 0.009, -0.036, 0]} r={0.017} h={0.005} axis="x" m={m.alu} seg={28} />
          </group>
        ))}
        <group ref={ball} position-y={-0.102}>
          <mesh material={m.shell}>
            <sphereGeometry args={[0.067, 40, 30]} />
          </mesh>
          {/* The face, with its lenses. */}
          <Cyl at={[0, 0, 0.046]} r={0.05} h={0.024} axis="z" m={m.black} seg={44} />
          <Cyl at={[0, 0, 0.058]} r={0.051} h={0.004} axis="z" m={m.grey} seg={44} />
          <Cyl at={[-0.014, 0.004, 0.064]} r={0.029} h={0.016} axis="z" m={m.black} seg={40} />
          <Cyl at={[-0.014, 0.004, 0.0725]} r={0.0265} h={0.003} axis="z" m={m.alu} seg={40} />
          <mesh position={[-0.014, 0.004, 0.071]} scale={[1, 1, 0.42]} material={m.glass}>
            <sphereGeometry args={[0.0235, 32, 20]} />
          </mesh>
          <Cyl at={[0.028, 0.016, 0.062]} r={0.0145} h={0.012} axis="z" m={m.black} seg={28} />
          <mesh position={[0.028, 0.016, 0.066]} scale={[1, 1, 0.4]} material={m.thermal}>
            <sphereGeometry args={[0.0118, 24, 16]} />
          </mesh>
          <Cyl at={[0.027, -0.017, 0.061]} r={0.0075} h={0.008} axis="z" m={m.glass} seg={20} />
          <group ref={eye} position={[-0.014, 0.004, 0.08]} />
        </group>
      </group>
    </group>
  )
}

/* ---------- the aircraft ---------- */

const BOOM = 0.3 // distance of each boom from the centre line

type Props = {
  prop: RefObject<THREE.Group | null>
  aim?: RefObject<CameraAim>
  /** Set to a point just in front of the camera's lens. */
  eye?: RefObject<THREE.Group | null>
  /** Render order, for a scene built of see-through layers: it is then drawn with them, in its place. */
  layer?: number
}

export default function Aircraft({ prop, aim, eye, layer }: Props) {
  const m = useMemo(() => materials(), [])
  const geo = useMemo(() => {
    const deg = Math.PI / 180
    const fin = loft([{ x: 0, y: 0, z: 0, chord: 0.21, thick: 0.1 }, { x: 0.15, y: 0, z: -0.035, chord: 0.18, thick: 0.1 }, { x: 0.3, y: 0, z: -0.075, chord: 0.14, thick: 0.1 }], 0, 14)
    fin.rotateZ(Math.PI / 2)
    const blade = loft(
      [
        { x: 0.016, y: 0, z: 0.008, chord: 0.022, twist: 58 * deg, thick: 0.3 },
        { x: 0.06, y: 0, z: 0.013, chord: 0.036, twist: 40 * deg, thick: 0.16 },
        { x: 0.13, y: 0, z: 0.013, chord: 0.034, twist: 24 * deg, thick: 0.12 },
        { x: 0.19, y: 0, z: 0.009, chord: 0.024, twist: 16 * deg, thick: 0.1 },
        { x: 0.213, y: 0, z: 0.004, chord: 0.01, twist: 14 * deg, thick: 0.1 },
      ],
      0.04,
      26,
    )
    return {
      wing: loft(
        [
          { x: 0, y: 0, z: 0.215, chord: 0.27, twist: 2.5 * deg, thick: 0.145 },
          { x: 0.3, y: 0.004, z: 0.21, chord: 0.262, twist: 2.2 * deg, thick: 0.14 },
          { x: 0.68, y: 0.022, z: 0.19, chord: 0.215, twist: 1 * deg, thick: 0.13, lean: 0.05 },
          { x: 1.02, y: 0.05, z: 0.165, chord: 0.168, twist: -0.5 * deg, thick: 0.12, lean: 0.12 },
          { x: 1.16, y: 0.076, z: 0.14, chord: 0.138, twist: -1 * deg, thick: 0.115, lean: 0.5 },
          { x: 1.215, y: 0.135, z: 0.105, chord: 0.105, thick: 0.11, lean: 1.15 },
          { x: 1.238, y: 0.215, z: 0.062, chord: 0.062, thick: 0.1, lean: 1.32 },
        ],
        0.028,
        64,
      ),
      fin,
      tail: loft([{ x: -BOOM - 0.02, y: 0, z: 0, chord: 0.135, thick: 0.1 }, { x: 0, y: 0, z: 0.006, chord: 0.145, thick: 0.1 }, { x: BOOM + 0.02, y: 0, z: 0, chord: 0.135, thick: 0.1 }], 0, 24),
      blade,
      hull: hull([
        { z: 0.66, w: 0.002, h: 0.002, y: -0.012, sq: 2 },
        { z: 0.645, w: 0.034, h: 0.03, y: -0.012, sq: 2 },
        { z: 0.58, w: 0.069, h: 0.062, y: -0.008, sq: 2.2 },
        { z: 0.45, w: 0.094, h: 0.09, y: 0, sq: 2.6 },
        { z: 0.27, w: 0.102, h: 0.108, y: 0.006, sq: 2.9 },
        { z: 0.05, w: 0.1, h: 0.108, y: 0.008, sq: 2.9 },
        { z: -0.16, w: 0.088, h: 0.092, y: 0.014, sq: 2.6 },
        { z: -0.31, w: 0.066, h: 0.066, y: 0.02, sq: 2.3 },
        { z: -0.385, w: 0.048, h: 0.048, y: 0.022, sq: 2 },
      ]),
      spinner: new THREE.LatheGeometry([[0.001, 0.055], [0.012, 0.05], [0.022, 0.034], [0.027, 0.012], [0.028, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 24).rotateX(-Math.PI / 2),
      boom: new THREE.CylinderGeometry(0.0125, 0.0165, 1.13, 18).rotateX(-Math.PI / 2),
      fairing: new THREE.SphereGeometry(1, 24, 16).scale(0.028, 0.026, 0.15),
      root: new THREE.SphereGeometry(1, 28, 18).scale(0.125, 0.04, 0.19),
    }
  }, [])
  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose())
      const { map, ...mats } = m
      Object.values(map).forEach((t) => t.dispose())
      Object.values(mats).forEach((x) => x.dispose())
    },
    [geo, m],
  )
  // Every part casts and takes shadows, where the scene has a shadow light.
  const root = useRef<THREE.Group>(null)
  useEffect(() => {
    root.current?.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      if (mesh.material !== m.disc) mesh.castShadow = mesh.receiveShadow = true
      if (layer === undefined) return
      // Solid parts are normally drawn before anything see-through, and the sky would cover them.
      mesh.renderOrder = layer
      ;(mesh.material as THREE.Material).transparent = true
    })
  }, [m, layer])

  return (
    <group ref={root}>
      <mesh geometry={geo.hull} material={m.hull} />
      {/* The wing sits on the fuselage, faired in. */}
      <mesh geometry={geo.root} material={m.plain} position={[0, 0.1, 0.09]} />
      {[1, -1].map((s) => (
        <group key={s}>
          <mesh geometry={geo.wing} material={m.wing} position={[0, 0.112, 0]} scale-x={s} />
          {/* Navigation lights: red on the left wing, green on the right. The nose is +z, so left is +x. */}
          <mesh position={[s * 1.19, 0.205, 0.118]} material={s > 0 ? m.red : m.green}>
            <sphereGeometry args={[0.009, 12, 10]} />
          </mesh>
          {/* Boom, its fairing under the wing, and the fin. */}
          <mesh geometry={geo.fairing} material={m.plain} position={[s * BOOM, 0.098, 0.06]} />
          <mesh geometry={geo.boom} material={m.carbon} position={[s * BOOM, 0.094, -0.49]} />
          <Cyl at={[s * BOOM, 0.094, -0.93]} r={0.0185} h={0.03} axis="z" m={m.grey} />
          <Cyl at={[s * BOOM, 0.094, -1.03]} r={0.0165} h={0.02} axis="z" m={m.grey} />
          <mesh geometry={geo.fin} material={m.fin} position={[s * BOOM, 0.092, -0.875]} />
          {/* Aileron and flap horns. */}
          <Box at={[s * 0.78, 0.112, 0.045]} size={[0.004, 0.02, 0.03]} m={m.black} />
          <Box at={[s * 0.42, 0.093, 0.035]} size={[0.004, 0.02, 0.03]} m={m.black} />
        </group>
      ))}
      <mesh geometry={geo.tail} material={m.tail} position={[0, 0.392, -0.945]} />

      {/* On top: satellite antenna, beacon and a blade aerial. Below: a skid. In front: the pitot tube. */}
      <Cyl at={[0, 0.118, 0.33]} r={0.036} h={0.014} m={m.grey} seg={36} />
      <mesh position={[0, 0.124, 0.33]} scale={[1, 0.4, 1]} material={m.plain}>
        <sphereGeometry args={[0.034, 28, 16]} />
      </mesh>
      <mesh position={[0, 0.112, -0.17]} material={m.red}>
        <sphereGeometry args={[0.01, 12, 10]} />
      </mesh>
      <Box at={[0, 0.142, -0.08]} rot={[-0.35, 0, 0]} size={[0.005, 0.07, 0.028]} m={m.black} />
      <Box at={[0, -0.106, 0.02]} size={[0.018, 0.014, 0.3]} m={m.black} />
      <Cyl at={[0.052, 0.0, 0.66]} r={0.0045} h={0.14} axis="z" m={m.alu} seg={12} />
      <Cyl at={[0.052, 0.0, 0.735]} r={0.0028} h={0.03} axis="z" m={m.alu} seg={10} />

      <Gimbal aim={aim} eye={eye} m={m} />

      {/* Motor, spinner and the twisted blades. */}
      <Cyl at={[0, 0.022, -0.4]} r={0.041} h={0.05} axis="z" m={m.black} seg={32} />
      {[0, 1, 2].map((i) => (
        <Cyl key={i} at={[0, 0.022, -0.388 - i * 0.012]} r={0.0425} h={0.004} axis="z" m={m.alu} seg={32} />
      ))}
      <group position={[0, 0.022, -0.437]}>
        <group ref={prop}>
          <mesh geometry={geo.blade} material={m.carbon} />
          <mesh geometry={geo.blade} material={m.carbon} rotation-z={Math.PI} />
          <mesh geometry={geo.spinner} material={m.alu} />
        </group>
        <mesh material={m.disc}>
          <ringGeometry args={[0.03, 0.214, 48]} />
        </mesh>
      </group>
    </group>
  )
}
