// WP-01: the About lines, flown. One fixed-wing aircraft over one stretch of
// ground; each line of the text changes what is drawn around it and where the
// camera stands:
//   0  where it is: position and attitude
//   1  fusion: scattered GPS fixes, and the smooth track estimated through them
//   2  flight hours: the long track over the terrain
//   3  GPS gone: the camera's view of the ground, matched to it
//   4  resilience: the uncertainty grows without a fix and closes on the next one
// It is an illustration drawn from formulas, not flight data, and is labelled so.
/* oxlint-disable react/immutability -- three.js uniforms and buffers are written every frame */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Studio, View } from './kit'
import { damp, usePointer } from './pointer'
import type { SceneProps } from './Stage'
import { heightAt, heightTexture, TILE } from './terrain'

const SPEED = 1.15 // world units per second
const ALT = 3.1
const SIGNAL = new THREE.Color('#8f223a')
const GRID = 24 // size of the ground patch that follows the aircraft
const SEG = 190

// The aircraft's path, in TypeScript and in GLSL. Keep the two the same.
const px = (s: number) => 2.6 * Math.sin(s * 0.13) + 1.1 * Math.sin(s * 0.29 + 1)
const py = (s: number) => ALT + 0.22 * Math.sin(s * 0.21)
const PATH = /* glsl */ `
  vec3 path(float s) {
    return vec3(2.6 * sin(s * 0.13) + 1.1 * sin(s * 0.29 + 1.0), ${ALT.toFixed(2)} + 0.22 * sin(s * 0.21), s);
  }
`

/** Camera for each beat: azimuth, elevation, distance, and how high it looks. It stands ahead of
 *  the aircraft, so the track recedes to the right, away from the text. */
const SHOTS = [
  { az: 0.72, el: 0.24, r: 6.6, up: -0.7 },
  { az: 0.42, el: 0.36, r: 7.6, up: -0.15 },
  { az: 0.36, el: 0.5, r: 11.5, up: -0.2 },
  { az: 0.95, el: 0.3, r: 9.4, up: -1.35 },
  { az: 0.6, el: 0.3, r: 7.8, up: -0.35 },
]

export type FlightProps = {
  /** The line being read, 0..4. Written by the section as it scrolls. */
  beat: RefObject<number>
}

/* ---------- ground ---------- */

const groundVert = /* glsl */ `
  uniform sampler2D uH;
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    w.y = texture2D(uH, w.xz / ${TILE.toFixed(1)}).r;
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const groundFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uH;
  uniform vec3 uLow, uMid, uHigh, uLine, uSignal, uPos;
  uniform vec2 uFoot, uFootDir;
  uniform float uFootOn, uFootSize, uTime;
  varying vec3 vW;

  float hAt(vec2 p) { return texture2D(uH, p / ${TILE.toFixed(1)}).r; }
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }

  void main() {
    // Slope light, from a low sun.
    float e = 0.14;
    float hx = hAt(vW.xz + vec2(e, 0.0)) - hAt(vW.xz - vec2(e, 0.0));
    float hz = hAt(vW.xz + vec2(0.0, e)) - hAt(vW.xz - vec2(0.0, e));
    vec3 n = normalize(vec3(-hx, 2.0 * e, -hz));
    float light = dot(n, normalize(vec3(0.75, 0.62, -0.35)));

    float h = vW.y;
    vec3 col = mix(uLow, uMid, smoothstep(0.1, 0.75, h));
    col = mix(col, uHigh, smoothstep(0.9, 2.0, h));
    col *= 0.62 + 0.62 * max(light, 0.0);

    // Contours, every fifth one heavier. They fade where they would crowd.
    float f = h / 0.13;
    float w = fwidth(f);
    float line = 1.0 - smoothstep(0.35, 1.25, abs(fract(f - 0.5) - 0.5) / w);
    float f5 = f / 5.0;
    float major = 1.0 - smoothstep(0.6, 1.8, abs(fract(f5 - 0.5) - 0.5) / fwidth(f5));
    float calm = 1.0 - smoothstep(0.35, 0.9, w);
    col = mix(col, uLine, max(line * 0.34, major * 0.62) * calm);

    // The aircraft's shadow.
    vec2 sd = vW.xz - uPos.xz - vec2(-0.35, 0.2);
    col *= 1.0 - 0.34 * exp(-dot(sd, sd) * 5.0);

    // The camera's footprint: its frame, a sweep, and the ground features it matches.
    if (uFootOn > 0.01) {
      vec2 d = vW.xz - uFoot;
      vec2 q = vec2(dot(d, vec2(uFootDir.y, -uFootDir.x)), dot(d, uFootDir)) / uFootSize;
      vec2 a = abs(q);
      float m = max(a.x, a.y);
      float px1 = fwidth(m);
      float inside = 1.0 - smoothstep(1.0 - px1, 1.0, m);
      float edge = 1.0 - smoothstep(px1 * 1.2, px1 * 2.4, abs(m - 1.0));
      col = mix(col, vec3(1.0), 0.2 * inside * uFootOn);
      vec2 cell = floor(vW.xz / 0.3);
      vec2 c = (fract(vW.xz / 0.3) - 0.5) * 0.3 - (vec2(hash(cell), hash(cell + 17.0)) - 0.5) * 0.14;
      float has = step(0.45, hash(cell + 5.0));
      float ring = length(c);
      float rw = fwidth(ring);
      float dotm = (1.0 - smoothstep(0.028, 0.028 + rw, ring)) + (1.0 - smoothstep(rw * 0.7, rw * 1.6, abs(ring - 0.06)));
      col = mix(col, uSignal, min(dotm, 1.0) * has * inside * uFootOn);
      float sweep = fract(uTime * 0.35) * 2.4 - 1.2;
      col = mix(col, uSignal, 0.35 * inside * uFootOn * exp(-pow((q.y - sweep) * 9.0, 2.0)));
      col = mix(col, uSignal, edge * uFootOn);
    }

    // The patch has no visible border: it dissolves into the page.
    float r = length(vW.xz - uPos.xz) / ${(GRID / 2).toFixed(1)};
    float alpha = 1.0 - smoothstep(0.5, 0.97, r);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`

/* ---------- the estimated track (a ribbon of constant screen width) ---------- */

const TRAIL = 220
const trailVert = /* glsl */ `
  attribute vec2 aIS; // index from the aircraft backwards, side
  uniform float uS, uLen, uWidth;
  uniform vec2 uRes;
  varying float vT;
  ${PATH}
  void main() {
    float t = aIS.x / ${(TRAIL - 1).toFixed(1)};
    float s = uS - t * uLen;
    vec4 a = projectionMatrix * viewMatrix * vec4(path(s), 1.0);
    vec4 b = projectionMatrix * viewMatrix * vec4(path(s - 0.05), 1.0);
    vec2 dir = normalize((b.xy / b.w - a.xy / a.w) * uRes + 1e-5);
    a.xy += vec2(-dir.y, dir.x) * aIS.y * uWidth / uRes * a.w;
    vT = t;
    gl_Position = a;
  }
`
const trailFrag = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uO;
  varying float vT;
  void main() {
    gl_FragColor = vec4(uColor, uO * pow(1.0 - vT, 0.7));
    #include <colorspace_fragment>
  }
`

/* ---------- raw GPS fixes: points scattered around the true path ---------- */

const FIXES = 150
const STEP = 0.16
const fixVert = /* glsl */ `
  attribute float aI;
  uniform float uS, uDpr, uOn;
  varying float vA;
  ${PATH}
  float h1(float n) { return fract(sin(mod(n, 971.0) * 12.9898) * 43758.5453); }
  void main() {
    float k = floor(uS / ${STEP.toFixed(2)}) - aI;
    vec3 r = vec3(h1(k), h1(k + 31.0), h1(k + 77.0)) + vec3(h1(k + 5.0), h1(k + 13.0), h1(k + 59.0)) - 1.0;
    vec3 p = path(k * ${STEP.toFixed(2)}) + r * vec3(0.62, 0.42, 0.3);
    float age = (uS - k * ${STEP.toFixed(2)}) / (${STEP.toFixed(2)} * ${FIXES.toFixed(1)});
    vA = uOn * (1.0 - age) * smoothstep(0.0, 0.01, age);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = uDpr * clamp(46.0 / -mv.z, 3.0, 9.0) * (1.0 + 1.6 * exp(-age * 60.0));
    gl_Position = projectionMatrix * mv;
  }
`
const fixFrag = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(uColor, vA * (1.0 - smoothstep(0.72, 1.0, d)));
    #include <colorspace_fragment>
  }
`

/* ---------- the uncertainty shell ---------- */

const shellVert = /* glsl */ `
  varying vec3 vN, vV, vO;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    vO = position;
    gl_Position = projectionMatrix * mv;
  }
`
const shellFrag = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uO;
  varying vec3 vN, vV, vO;
  void main() {
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    float lat = asin(clamp(vO.y, -1.0, 1.0)) * 5.1;
    float lon = atan(vO.z, vO.x) * 2.55;
    float g = max(1.0 - smoothstep(0.5, 1.6, abs(fract(lat) - 0.5) / fwidth(lat)),
                  1.0 - smoothstep(0.5, 1.6, abs(fract(lon) - 0.5) / fwidth(lon)));
    gl_FragColor = vec4(uColor, uO * (0.06 + 0.75 * rim + 0.2 * g));
    #include <colorspace_fragment>
  }
`

/* ---------- the aircraft: a small fixed wing with a pusher propeller, nose toward +z ---------- */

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

function Aircraft({ prop }: { prop: RefObject<THREE.Group | null> }) {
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

/** Body axes: forward, right, down, as a flight controller has them. */
function Axes({ group }: { group: RefObject<THREE.Group | null> }) {
  const axes: { rot: [number, number, number]; color: string; len: number }[] = [
    { rot: [Math.PI / 2, 0, 0], color: '#8f223a', len: 1.15 },
    { rot: [0, 0, Math.PI / 2], color: '#504f3d', len: 1.4 },
    { rot: [Math.PI, 0, 0], color: '#484959', len: 0.7 },
  ]
  return (
    <group ref={group}>
      {axes.map((a) => (
        <group key={a.color} rotation={a.rot}>
          <mesh position-y={a.len / 2}>
            <cylinderGeometry args={[0.009, 0.009, a.len, 8]} />
            <meshBasicMaterial color={a.color} />
          </mesh>
          <mesh position-y={a.len}>
            <coneGeometry args={[0.035, 0.12, 14]} />
            <meshBasicMaterial color={a.color} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function World({ beat, still }: FlightProps & { still: boolean }) {
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)
  const pointer = usePointer(1.2)

  const ground = useRef<THREE.Mesh>(null)
  const craft = useRef<THREE.Group>(null)
  const prop = useRef<THREE.Group>(null)
  const axes = useRef<THREE.Group>(null)
  const shell = useRef<THREE.Mesh>(null)
  const plumb = useRef<THREE.Group>(null)
  const rays = useRef<THREE.LineSegments>(null)

  const m = useMemo(() => {
    const c = (v: string) => ({ value: new THREE.Color(v) })
    const groundGeo = new THREE.PlaneGeometry(GRID, GRID, SEG, SEG)
    groundGeo.rotateX(-Math.PI / 2)
    const groundMat = new THREE.ShaderMaterial({
      vertexShader: groundVert,
      fragmentShader: groundFrag,
      transparent: true,
      uniforms: {
        uH: { value: heightTexture() },
        uLow: c('#a99a86'),
        uMid: c('#c4b9ab'),
        uHigh: c('#e6e8ee'),
        uLine: c('#484959'),
        uSignal: c('#8f223a'),
        uPos: { value: new THREE.Vector3() },
        uFoot: { value: new THREE.Vector2() },
        uFootDir: { value: new THREE.Vector2(0, 1) },
        uFootOn: { value: 0 },
        uFootSize: { value: 1 },
        uTime: { value: 0 },
      },
    })
    const strip = new Float32Array(TRAIL * 4)
    const index: number[] = []
    for (let i = 0; i < TRAIL; i++) {
      strip.set([i, 1, i, -1], i * 4)
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2)
    }
    const trailGeo = new THREE.BufferGeometry()
    trailGeo.setAttribute('aIS', new THREE.BufferAttribute(strip, 2))
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3))
    trailGeo.setIndex(index)
    const trailMat = new THREE.ShaderMaterial({
      vertexShader: trailVert,
      fragmentShader: trailFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uS: { value: 0 }, uLen: { value: 6 }, uWidth: { value: 2 }, uRes: { value: new THREE.Vector2(1, 1) }, uColor: { value: SIGNAL }, uO: { value: 1 } },
    })
    const fixGeo = new THREE.BufferGeometry()
    fixGeo.setAttribute('aI', new THREE.BufferAttribute(Float32Array.from({ length: FIXES }, (_, i) => i), 1))
    fixGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FIXES * 3), 3))
    const fixMat = new THREE.ShaderMaterial({
      vertexShader: fixVert,
      fragmentShader: fixFrag,
      transparent: true,
      depthWrite: false,
      uniforms: { uS: { value: 0 }, uDpr: { value: 1 }, uOn: { value: 0 }, uColor: c('#484959') },
    })
    const shellMat = new THREE.ShaderMaterial({
      vertexShader: shellVert,
      fragmentShader: shellFrag,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: SIGNAL }, uO: { value: 0 } },
    })
    const rayGeo = new THREE.BufferGeometry()
    rayGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3))
    const rayMat = new THREE.LineBasicMaterial({ color: SIGNAL, transparent: true, opacity: 0 })
    return { groundGeo, groundMat, trailGeo, trailMat, fixGeo, fixMat, shellMat, rayGeo, rayMat }
  }, [])
  useEffect(
    () => () => {
      m.groundMat.uniforms.uH.value.dispose()
      Object.values(m).forEach((x) => x.dispose())
    },
    [m],
  )

  const st = useRef({
    s: 60,
    w: SHOTS.map((_, i): number => (i === 0 ? 1 : 0)),
    bank: 0,
    shell: 0.2,
    cam: { ...SHOTS[0] },
    pos: new THREE.Vector3(),
    look: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    drift: 0,
    ppx: 0,
    ppy: 0,
    fix: 0,
  })

  useFrame(({ camera, clock }, delta) => {
    const v = st.current
    const dt = Math.min(delta, 0.05)
    const t = clock.elapsedTime
    const b = Math.max(0, Math.min(SHOTS.length - 1, beat.current ?? 0))
    if (!still) v.s += SPEED * dt

    // Each beat has a weight that eases in and out, so the drawings cross-fade.
    v.w.forEach((w, i) => (v.w[i] = still ? (i === b ? 1 : 0) : damp(w, i === b ? 1 : 0, 3.2, dt)))
    const [where, fusion, hours, vision, resilient] = v.w

    // Where the aircraft is, which way it points, and how it banks into the turn.
    v.pos.set(px(v.s), py(v.s), v.s)
    v.dir.set(px(v.s + 0.1) - px(v.s - 0.1), py(v.s + 0.1) - py(v.s - 0.1), 0.2).normalize()
    const curve = (px(v.s + 0.6) - 2 * px(v.s) + px(v.s - 0.6)) / 0.36
    v.bank = damp(v.bank, THREE.MathUtils.clamp(-curve * 3.4, -0.6, 0.6), 3, dt)
    const c = craft.current
    if (c) {
      c.position.copy(v.pos)
      v.look.copy(v.pos).add(v.dir)
      c.lookAt(v.look)
      c.rotateZ(v.bank + 0.03 * Math.sin(t * 1.3))
      c.rotateX(0.025 * Math.sin(t * 0.9))
    }
    if (prop.current && !still) prop.current.rotation.z += dt * 34
    if (axes.current) {
      axes.current.visible = where > 0.02
      axes.current.scale.setScalar(Math.max(0.001, where))
    }

    // Camera: a blend of the beat's shot, a slow drift, and a little of the pointer.
    const shot = SHOTS[b]
    const k = still ? 1e6 : 1.7
    v.cam.az = damp(v.cam.az, shot.az, k, dt)
    v.cam.el = damp(v.cam.el, shot.el, k, dt)
    // Narrow windows leave less room beside the text: stand further back.
    const back = Math.max(1, 1.8 / (size.width / size.height))
    v.cam.r = damp(v.cam.r, shot.r * back, k, dt)
    v.cam.up = damp(v.cam.up, shot.up, k, dt)
    v.ppx = damp(v.ppx, pointer.current.on ? pointer.current.x : 0, 2.5, dt)
    v.ppy = damp(v.ppy, pointer.current.on ? pointer.current.y : 0, 2.5, dt)
    const az = v.cam.az + 0.12 * Math.sin(t * 0.16) - v.ppx * 0.16
    const el = v.cam.el - v.ppy * 0.07
    camera.position.set(
      v.pos.x + Math.sin(az) * Math.cos(el) * v.cam.r,
      v.pos.y + Math.sin(el) * v.cam.r,
      v.pos.z + Math.cos(az) * Math.cos(el) * v.cam.r,
    )
    v.look.copy(v.pos)
    v.look.y += v.cam.up
    camera.lookAt(v.look)

    // The ground patch follows in whole grid steps, so its vertices never swim.
    const cell = GRID / SEG
    ground.current?.position.set(Math.round(v.pos.x / cell) * cell, 0, Math.round(v.pos.z / cell) * cell)
    const g = m.groundMat.uniforms
    g.uPos.value.copy(v.pos)
    g.uTime.value = t
    const gy = heightAt(v.pos.x, v.pos.z)

    // The camera's footprint, a little ahead, and the rays to its corners.
    const fx = v.pos.x + v.dir.x * 0.5
    const fz = v.pos.z + v.dir.z * 0.5
    const half = g.uFootSize.value
    const len = Math.hypot(v.dir.x, v.dir.z)
    const ux = v.dir.x / len
    const uz = v.dir.z / len
    g.uFoot.value.set(fx, fz)
    g.uFootDir.value.set(ux, uz)
    g.uFootOn.value = vision
    m.rayMat.opacity = vision * 0.75
    if (rays.current) {
      rays.current.visible = vision > 0.02
      const a = m.rayGeo.attributes.position as THREE.BufferAttribute
      ;[[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j], n) => {
        const x = fx + (uz * i + ux * j) * half
        const z = fz + (-ux * i + uz * j) * half
        a.setXYZ(n * 2, v.pos.x + v.dir.x * 0.36, v.pos.y - 0.12, v.pos.z + v.dir.z * 0.36)
        a.setXYZ(n * 2 + 1, x, heightAt(x, z) + 0.01, z)
      })
      a.needsUpdate = true
    }

    // The plumb line to the ground: where it is.
    if (plumb.current) {
      plumb.current.visible = where > 0.02
      plumb.current.position.set(v.pos.x, gy, v.pos.z)
      const tall = (v.pos.y - gy) * where
      plumb.current.children[0].scale.y = tall
      plumb.current.children[0].position.y = tall / 2
      plumb.current.children[1].scale.setScalar(where * (1 + 0.12 * Math.sin(t * 2.4)))
    }

    // Track and GPS fixes.
    const tr = m.trailMat.uniforms
    tr.uS.value = v.s - 0.42
    tr.uLen.value = still ? 14 : damp(tr.uLen.value, 2 + 9 * fusion + 13 * hours + 3 * vision + 7 * resilient, 1.6, dt)
    tr.uWidth.value = (1.6 + 1.2 * hours + 0.8 * fusion) * gl.getPixelRatio()
    tr.uRes.value.set(size.width * gl.getPixelRatio(), size.height * gl.getPixelRatio())
    const fx2 = m.fixMat.uniforms
    fx2.uS.value = v.s - 0.42
    fx2.uDpr.value = gl.getPixelRatio()
    fx2.uOn.value = fusion

    // Uncertainty: about six seconds of growth without a fix, then it closes.
    v.fix = still ? 3.5 : (v.fix + dt) % 7
    const target = v.fix < 5.6 ? 0.8 + v.fix * 0.09 : 0.75
    v.shell = still ? target : damp(v.shell, target, v.fix < 5.6 ? 3 : 7, dt)
    m.shellMat.uniforms.uO.value = resilient * 0.5
    if (shell.current) {
      shell.current.visible = resilient > 0.02
      shell.current.position.copy(v.pos)
      shell.current.scale.set(v.shell * 1.1, v.shell * 0.74, v.shell * 1.1)
    }
  })

  return (
    <>
      <mesh ref={ground} geometry={m.groundGeo} material={m.groundMat} frustumCulled={false} />
      <mesh geometry={m.trailGeo} material={m.trailMat} frustumCulled={false} renderOrder={2} />
      <points geometry={m.fixGeo} material={m.fixMat} frustumCulled={false} renderOrder={3} />
      <lineSegments ref={rays} geometry={m.rayGeo} material={m.rayMat} frustumCulled={false} renderOrder={2} />
      <group ref={plumb}>
        <mesh>
          <cylinderGeometry args={[0.008, 0.008, 1, 6]} />
          <meshBasicMaterial color="#8f223a" />
        </mesh>
        <mesh rotation-x={-Math.PI / 2} position-y={0.06}>
          <ringGeometry args={[0.16, 0.19, 40]} />
          <meshBasicMaterial color="#8f223a" depthTest={false} transparent />
        </mesh>
      </group>
      <group ref={craft}>
        <Aircraft prop={prop} />
        <Axes group={axes} />
      </group>
      <mesh ref={shell} material={m.shellMat} renderOrder={4}>
        <sphereGeometry args={[1, 48, 32]} />
      </mesh>
    </>
  )
}

/** Puts the subject in the right part of the canvas; the text has the left. */
function Offset() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  useEffect(() => {
    camera.setViewOffset(size.width, size.height, -size.width * 0.27, size.height * 0.02, size.width, size.height)
    return () => camera.clearViewOffset()
  }, [camera, size])
  return null
}

export default function FlightScene({ beat, ...rest }: SceneProps & FlightProps) {
  return (
    <View {...rest} fov={34} position={[3, 4, 64]}>
      <Studio intensity={0.6} />
      <Offset />
      <World beat={beat} still={rest.still} />
    </View>
  )
}
