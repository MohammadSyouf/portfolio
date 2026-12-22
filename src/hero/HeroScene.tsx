// The WebGL hero: one 3D world. On the right the photo, stood up in space by its depth
// map; on the left the same ground as a relief map, where the photo ends. Scrolling flies
// the camera down the road into it. On load a scan runs across: the photo resolves from a
// point cloud, then the map is drawn out from its edge.
//
// Back to front: sky (clouds drift; mirrored past the photo's edge), map, plate (the
// background with person and drone inpainted, displaced by depth), drone, person. The person
// is one flat cut-out standing at his own distance; he is never displaced or distorted.
/* oxlint-disable react/immutability -- three.js uniforms, cameras and buffers are written every frame */
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { droneAway, heroDive } from '../lib/droneAway'
import { heightTexture } from '../scenes/terrain'
import { crack, heroUrls } from './layers'
import { ASPECT, DEPTH_SLOPE, DEPTH_ZERO, EYE, FOCAL, groundZ, HORIZON, MAP_GLSL, mapY, onMap, rayX, rayY, VANISH } from './world'

export type HeroSceneProps = {
  active: boolean // false when off-screen: the render loop stops
  /** The labels of the map's markers; the scene places them. */
  labels: RefObject<(HTMLElement | null)[]>
  onReady: () => void
  onSettled: () => void
  onLost: () => void
}

const GRID = { x: 180, y: 240 } // point-cloud resolution
const LEFT = -2.7 // how far the map runs, in photo widths left of the photo
const PERSON_Z = groundZ(0.985) // where his feet are
const DRONE_Z = 3.4
const DIVE = new THREE.Vector3(-0.28, 0.3, -6.2) // where the scroll takes the camera

/** The markers: across the field (0 left, 1 at the photo), down the hero, and pole height as a share of it. */
const MARKERS = [
  { x: 0.15, v: 0.945, pole: 0.09 },
  { x: 0.42, v: 0.845, pole: 0.075 },
  { x: 0.7, v: 0.755, pole: 0.065 },
]

const raw = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return { value: new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255) }
}

/* Where a fragment is on screen, as (u, v) of the photo; and the scan that uncovers everything. */
const SCREEN = /* glsl */ `
  uniform float uDive;
  uniform vec2 uText; // the text block's right and bottom edges, as (u, v)
  uniform vec3 uPanel; // photo's left edge, its width, the canvas height, in device px
  uniform float uReveal;
  vec2 screenUV() { return vec2((gl_FragCoord.x - uPanel.x) / uPanel.y, 1.0 - gl_FragCoord.y / uPanel.z); }
  float quiet(vec2 s) { return (1.0 - smoothstep(uText.x - 0.06, uText.x + 0.2, s.x)) * (1.0 - smoothstep(uText.y - 0.02, uText.y + 0.1, s.y)) * (1.0 - smoothstep(0.05, 0.35, uDive)); }
  float uncovered(vec2 s) { return smoothstep(0.0, 0.006, s.x - uReveal); }
  vec3 scanned(vec3 col, vec2 s) {
    float behind = s.x - uReveal;
    float tint = 1.0 - smoothstep(0.0, 0.18, behind);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(0.79, 0.83, 0.89) * (0.35 + lum * 0.8), tint * 0.5);
    return mix(col, vec3(0.98), exp(-abs(behind) * 700.0) * 0.85);
  }
`

const skyVert = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.9999, 1.0); }`
const skyFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uSky;
  uniform float uTime;
  ${SCREEN}
  void main() {
    vec2 s = screenUV();
    vec2 c = vec2(${VANISH.toFixed(3)}, ${HORIZON.toFixed(3)});
    vec2 p = c + (s - c) * (1.0 - 0.07 * uDive);
    p.x -= 0.018 * sin(uTime * 0.045);
    vec3 col = texture2D(uSky, vec2(p.x, 1.0 - p.y)).rgb;
    // Past the photo the clouds go on, softer, and clear before the horizon and behind the text.
    float side = smoothstep(0.2, -0.05, s.x);
    float a = mix(1.0, (0.62 - 0.4 * smoothstep(-0.1, -1.1, s.x)) * (1.0 - smoothstep(mix(0.2, 0.08, smoothstep(-0.2, -0.6, s.x)), mix(0.36, 0.28, smoothstep(-0.2, -0.6, s.x)), s.y)), side);
    gl_FragColor = vec4(scanned(col, s), a * uncovered(s));
  }
`

const mapVert = /* glsl */ `
  ${MAP_GLSL}
  varying vec3 vW;
  void main() {
    vW = vec3(position.x, mapY(position.xz), position.z);
    gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  }
`
const mapFrag = /* glsl */ `
  precision highp float;
  ${MAP_GLSL}
  ${SCREEN}
  uniform vec3 uLow, uMid, uHigh, uLine, uHaze, uSignal;
  uniform float uTime, uSweep;
  varying vec3 vW;
  void main() {
    vec2 s = screenUV();
    float far = -vW.z;
    float e = 0.07 + far * 0.006;
    float hx = mapY(vW.xz + vec2(e, 0.0)) - mapY(vW.xz - vec2(e, 0.0));
    float hz = mapY(vW.xz + vec2(0.0, e)) - mapY(vW.xz - vec2(0.0, e));
    vec3 n = normalize(vec3(-hx, 2.0 * e, -hz));
    float light = dot(n, normalize(vec3(0.7, 0.62, 0.3)));
    float h = vW.y + ${EYE.toFixed(2)};
    vec3 col = mix(uLow, uMid, smoothstep(0.05, 0.8, h));
    col = mix(col, uHigh, smoothstep(0.8, 2.0, h));
    col *= 0.64 + 0.58 * max(light, 0.0);

    // The ground stays calm behind the text.
    float calm = 1.0 - 0.9 * quiet(s);

    // Contours, every fifth one heavier.
    float f = h / 0.13;
    float w = fwidth(f);
    float line = 1.0 - smoothstep(0.35, 1.3, abs(fract(f - 0.5) - 0.5) / w);
    float f5 = f / 5.0;
    float major = 1.0 - smoothstep(0.6, 1.8, abs(fract(f5 - 0.5) - 0.5) / fwidth(f5));
    col = mix(col, uLine, max(line * 0.3, major * 0.5) * (1.0 - smoothstep(0.22, 0.6, w)) * smoothstep(0.02, 0.12, h) * calm * (1.0 - smoothstep(4.5, 12.0, far) * 0.88));

    // The survey grid, one square a metre.
    vec2 g = abs(fract(vW.xz - 0.5) - 0.5) / fwidth(vW.xz);
    float edge = smoothstep(0.14, -0.12, s.x);
    col = mix(col, uLine, (1.0 - smoothstep(0.2, 1.2, min(g.x, g.y))) * 0.2 * edge * calm * (1.0 - smoothstep(6.0, 16.0, far)));

    // The lidar's sweep, going out over the ground.
    float d = length(vW.xz - vec2(0.2, -2.2));
    float ring = exp(-pow((d - uSweep) / (0.05 + 0.045 * far), 2.0)) + 0.35 * exp(-max(uSweep - d, 0.0) * 1.1) * step(d, uSweep);
    col = mix(col, uSignal, ring * 0.26 * edge * calm * (1.0 - smoothstep(9.0, 20.0, d)));

    col = mix(col, uHaze, max(smoothstep(6.0, 26.0, far) * 0.9, 0.55 * quiet(s) * smoothstep(3.0, 9.0, far)));
    float a = 1.0 - smoothstep(26.0, 48.0, far);
    gl_FragColor = vec4(scanned(col, s), a * uncovered(s));
  }
`

/* Depth of the photo at a point, as "v below the horizon" of ground at that distance. */
const DEPTH = /* glsl */ `
  uniform sampler2D uDepth;
  float below(vec2 uv) {
    float d = (texture2D(uDepth, vec2(uv.x, 1.0 - uv.y)).r - ${DEPTH_ZERO.toFixed(3)}) / ${DEPTH_SLOPE.toFixed(3)};
    // The road is a plane: where the map agrees with it, use the plane, which has no steps.
    float g = uv.y - ${HORIZON.toFixed(3)};
    d = mix(g, d, smoothstep(0.012, 0.035, abs(d - g)));
    return max(max(d, g), 0.012);
  }
  vec3 place(vec2 uv, float b) {
    float z = ${(EYE * FOCAL).toFixed(4)} / b;
    return vec3((uv.x - ${VANISH.toFixed(3)}) * ${(ASPECT / FOCAL).toFixed(4)} * z, (${HORIZON.toFixed(3)} - uv.y) / ${FOCAL.toFixed(3)} * z, -z);
  }
`

const plateVert = /* glsl */ `
  attribute vec2 aUv;
  ${DEPTH}
  varying vec2 vUv;
  void main() {
    vUv = aUv;
    gl_Position = projectionMatrix * viewMatrix * vec4(place(aUv, below(aUv)), 1.0);
  }
`
const plateFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uPlate, uSkyMask;
  ${SCREEN}
  varying vec2 vUv;
  void main() {
    vec2 t = vec2(vUv.x, 1.0 - vUv.y);
    vec2 s = screenUV();
    float land = 1.0 - smoothstep(0.25, 0.75, texture2D(uSkyMask, t).r);
    // The photo gives way to the map at its left edge: softly on the road, sooner at the skyline.
    float rim = smoothstep(0.0, mix(0.24, 0.16, step(vUv.y, 0.47)), vUv.x);
    gl_FragColor = vec4(scanned(texture2D(uPlate, t).rgb, s), land * rim * uncovered(s));
  }
`

const cutVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const cutFrag = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uOn;
  ${SCREEN}
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uMap, vUv);
    vec2 s = screenUV();
    gl_FragColor = vec4(scanned(c.rgb, s), c.a * uOn * uncovered(s));
  }
`

/* The photo as a cloud of returns, each at its own place, until the scan reaches it. */
const pointsVert = /* glsl */ `
  attribute vec2 aUv;
  attribute vec3 aRand;
  uniform sampler2D uColor;
  uniform float uReveal, uIntro, uSize;
  ${DEPTH}
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float near = 1.0 - smoothstep(0.0, 0.3, uReveal - aUv.x);
    vec3 p = place(aUv, below(aUv));
    p += aRand * 0.05 * length(p) * (1.0 - near) ;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * mix(0.7 + aRand.x * 0.5, 1.0, near);
    vec3 col = texture2D(uColor, vec2(aUv.x, 1.0 - aUv.y)).rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vColor = mix(vec3(0.30, 0.32, 0.38) + lum * 0.55, col, near);
    float keep = step(aRand.x * 0.5 + 0.5, mix(0.4, 1.0, near));
    float waiting = 1.0 - smoothstep(0.0, 0.05, aUv.x - uReveal);
    vAlpha = uIntro * (0.6 + 0.4 * near) * waiting * keep * smoothstep(0.0, 0.14, aUv.x);
  }
`
const pointsFrag = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.34, r));
  }
`

const URLS = [heroUrls.plate, heroUrls.skyPlate, heroUrls.sky, heroUrls.depth, heroUrls.person, heroUrls.drone, heroUrls.photo, heroUrls.depthFull]

/** A flat cut-out covering the photo's whole frame, standing `z` metres away. */
function frameAt(z: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  const p: number[] = []
  const uv: number[] = []
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    p.push(rayX(u) * z, rayY(v) * z, -z)
    uv.push(u, 1 - v)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex([0, 2, 1, 1, 2, 3])
  return g
}

/** The map's mesh: rows spaced evenly on screen, from under the camera to the skyline. */
function mapGeometry(): THREE.BufferGeometry {
  const [nx, nz] = [230, 150]
  const p = new Float32Array((nx + 1) * (nz + 1) * 3)
  const idx: number[] = []
  let k = 0
  for (let j = 0; j <= nz; j++) {
    const z = 1.1 * Math.pow(50 / 1.1, j / nz)
    for (let i = 0; i <= nx; i++) {
      p[k++] = rayX(LEFT + (0.34 - LEFT) * (i / nx)) * z
      p[k++] = 0
      p[k++] = -z
      if (i < nx && j < nz) {
        const a = j * (nx + 1) + i
        idx.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(p, 3))
  g.setIndex(idx)
  return g
}

function plateGeometry(): THREE.BufferGeometry {
  const [nx, ny] = [150, 220]
  const uv = new Float32Array((nx + 1) * (ny + 1) * 2)
  const idx: number[] = []
  let k = 0
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      // A little past the frame on the right and below, so a moving camera never sees its edge.
      uv[k++] = (i / nx) * 1.14
      uv[k++] = (j / ny) * 1.12
      if (i < nx && j < ny) {
        const a = j * (nx + 1) + i
        idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nx + 1) * (ny + 1) * 3), 3))
  g.setIndex(idx)
  return g
}

function cloudGeometry(): THREE.BufferGeometry {
  const n = GRID.x * GRID.y
  const uv = new Float32Array(n * 2)
  const rand = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    uv[i * 2] = ((i % GRID.x) + 0.5) / GRID.x
    uv[i * 2 + 1] = (Math.floor(i / GRID.x) + 0.5) / GRID.y
    for (let j = 0; j < 3; j++) rand[i * 3 + j] = Math.random() * 2 - 1
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('aRand', new THREE.BufferAttribute(rand, 3))
  return g
}

function World({ labels, onReady, onSettled, onLost }: Omit<HeroSceneProps, 'active'>) {
  const textures = useLoader(THREE.TextureLoader, URLS)
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera

  const m = useMemo(() => {
    const [plate, skyPlate, skyMask, depth, person, drone, photo, depthFull] = textures
    for (const t of textures) {
      t.colorSpace = THREE.NoColorSpace // the photo's sRGB values are used as they are
      t.generateMipmaps = false
      t.minFilter = THREE.LinearFilter
      t.needsUpdate = true
    }
    skyPlate.wrapS = THREE.MirroredRepeatWrapping
    // One set of shared uniforms, so a single write reaches every layer.
    const shared = {
      uPanel: { value: new THREE.Vector3(0, 1, 1) },
      uText: { value: new THREE.Vector2(-0.4, 0.55) },
      uReveal: { value: 1.3 },
      uTime: { value: 0 },
      uDive: { value: 0 },
      uH: { value: heightTexture() },
      uSweep: { value: 0 },
      uDepth: { value: depth },
    }
    const mat = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, depthOn: boolean) =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthTest: depthOn, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, ...uniforms } })
    const path = new LineMaterial({ color: '#8f223a', linewidth: 2, dashed: true, dashSize: 0.11, gapSize: 0.08, transparent: true, opacity: 0, depthTest: false })
    const poles = new THREE.LineBasicMaterial({ color: '#8f223a', transparent: true, opacity: 0, depthTest: false })
    return {
      shared,
      sky: mat(skyVert, skyFrag, { uSky: { value: skyPlate } }, false),
      map: mat(mapVert, mapFrag, { uLow: raw('#b7b0a7'), uMid: raw('#cbc2b6'), uHigh: raw('#eceef2'), uLine: raw('#484959'), uHaze: raw('#cdd3de'), uSignal: raw('#8f223a') }, false),
      plate: mat(plateVert, plateFrag, { uPlate: { value: plate }, uSkyMask: { value: skyMask } }, false),
      person: mat(cutVert, cutFrag, { uMap: { value: person }, uOn: { value: 1 } }, false),
      drone: mat(cutVert, cutFrag, { uMap: { value: drone }, uOn: { value: 1 } }, false),
      cloud: mat(pointsVert, pointsFrag, { uColor: { value: photo }, uDepth: { value: depthFull }, uIntro: { value: 0 }, uSize: { value: 2 } }, false),
      path,
      poles,
    }
  }, [textures])
  // The map hides what is behind its own hills.
  useEffect(() => {
    m.map.depthTest = true
    m.map.depthWrite = true
  }, [m])

  const geo = useMemo(
    () => ({ sky: new THREE.PlaneGeometry(2, 2), map: mapGeometry(), plate: plateGeometry(), person: frameAt(PERSON_Z), drone: frameAt(DRONE_Z), cloud: cloudGeometry(), poles: new THREE.BufferGeometry(), rings: new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2) }),
    [],
  )

  // The photo's frame on the canvas: full height, against the right edge (index.css: .hero-panel).
  const pw = size.height * ASPECT
  const left = size.width - pw
  const tops = useRef<THREE.Vector3[]>([])
  const feet = useRef<(THREE.Mesh | null)[]>([])
  const lines = useMemo(() => [new Line2(new LineGeometry(), m.path), new Line2(new LineGeometry(), m.path)], [m])

  useEffect(() => {
    // An off-axis projection, so the photo's own vanishing point is the camera's axis.
    const near = 0.05
    const k = near / (FOCAL * size.height)
    const cx = left + VANISH * pw
    const cy = HORIZON * size.height
    camera.projectionMatrix.makePerspective(-cx * k, (size.width - cx) * k, cy * k, -(size.height - cy) * k, near, 120)
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    const dpr = gl.getPixelRatio()
    m.shared.uPanel.value.set(left * dpr, pw * dpr, size.height * dpr)
    // The text block, as laid out (before any scroll moves it).
    const copy = document.querySelector<HTMLElement>('.hero-copy')
    if (copy) {
      const words = copy.querySelector<HTMLElement>('h1')
      const range = document.createRange()
      if (words) range.selectNodeContents(words)
      const right = words ? copy.offsetLeft + range.getBoundingClientRect().width : copy.offsetWidth
      m.shared.uText.value.set((right - left) / pw, (copy.offsetTop + copy.offsetHeight) / size.height)
    }
    m.cloud.uniforms.uSize.value = Math.max(1.5, (pw / GRID.x) * dpr * 1.15)
    m.path.resolution.set(size.width, size.height)

    // The markers, and the flight plan through them to the road and the skyline.
    const u = (x: number) => (x * left) / pw - left / pw
    // They stand under the text: on a short window the far ones come closer.
    const room = m.shared.uText.value.y + 0.03 + 66 / size.height + MARKERS[2].pole
    const far = Math.min(0.88, Math.max(MARKERS[2].v, room))
    const vs = [MARKERS[0].v, Math.max(MARKERS[1].v, (MARKERS[0].v + far) / 2), far]
    const pole: number[] = []
    tops.current = MARKERS.map((k2, i) => {
      const p = onMap(u(k2.x), vs[i])
      feet.current[i]?.position.set(p.x, p.y + 0.012, p.z)
      pole.push(p.x, p.y, p.z, p.x, p.y + (k2.pole * -p.z) / FOCAL, p.z)
      return new THREE.Vector3(p.x, p.y + (k2.pole * -p.z) / FOCAL, p.z)
    })
    geo.poles.setAttribute('position', new THREE.Float32BufferAttribute(pole, 3))
    const lay = (pts: THREE.Vector3[]) =>
      new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(260).flatMap((p) => [p.x, Math.max(p.y, mapY(p.x, p.z)) + 0.015, p.z])
    const plan = [onMap(u(-0.06), 1.04), ...MARKERS.map((k2, i) => onMap(u(k2.x), vs[i])), onMap(u(MARKERS[2].x + 0.24), far - 0.012), onMap(0.08, 0.56), onMap(0.2, 0.475), onMap(VANISH - 0.01, 0.447)]
    const road = [...crack.map(([a, b]) => onMap(a, b)).reverse(), onMap(0.3, 0.5), onMap(0.265, 0.462), onMap(VANISH + 0.005, 0.447)]
    ;[plan, road].forEach((pts, i) => {
      lines[i].geometry.dispose()
      lines[i].geometry = new LineGeometry()
      lines[i].geometry.setPositions(lay(pts))
      lines[i].computeLineDistances()
      lines[i].frustumCulled = false
    })
  }, [camera, size, left, pw, gl, m, geo, lines])

  // Pointer target, in -1..1 across the viewport.
  const target = useRef(new THREE.Vector2())
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') target.current.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1))
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  // The scan-in: the camera settles into the photo's own viewpoint as the scan crosses.
  const intro = useRef({ reveal: 1.3, cloud: 0, back: 1, plan: 0, done: false })
  useEffect(() => {
    onReady()
    const s = intro.current
    const end = -left / pw - 0.25
    const tl = gsap.timeline({
      onComplete: () => {
        s.done = true
        onSettled()
      },
    })
    tl.to(s, { cloud: 1, duration: 0.6, ease: 'power2.out' }, 0)
      .to(s, { back: 0, duration: 2.8, ease: 'power3.inOut' }, 0)
      .to(s, { reveal: end, duration: 2.7, ease: 'power1.inOut' }, 0.4)
      .to(s, { plan: 1, duration: 1, ease: 'power2.out' }, 2.5)
    return () => {
      tl.kill()
    }
    // Runs once: a resize during the scan only moves its end.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [onReady, onSettled])

  // WebGL context loss: hand back to the CSS hero.
  useEffect(() => {
    const el = gl.domElement
    const lost = (e: Event) => {
      e.preventDefault()
      onLost()
    }
    el.addEventListener('webglcontextlost', lost)
    return () => el.removeEventListener('webglcontextlost', lost)
  }, [gl, onLost])

  useEffect(
    () => () => {
      Object.values(geo).forEach((g) => g.dispose())
      lines.forEach((l) => l.geometry.dispose())
      m.shared.uH.value.dispose()
      for (const x of [m.sky, m.map, m.plate, m.person, m.drone, m.cloud, m.path, m.poles]) x.dispose()
      for (const t of textures) t.dispose()
      useLoader.clear(THREE.TextureLoader, URLS)
      heroDive.dx = heroDive.dy = 0
    },
    [geo, lines, m, textures],
  )

  const cloud = useRef<THREE.Points>(null)
  const ptr = useRef(new THREE.Vector2())
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const s = intro.current
    const end = -left / pw - 0.25
    const p = heroDive.v
    const go = p * p * (3 - 2 * p) * 0.8 + p * 0.2

    m.shared.uTime.value = t
    m.shared.uDive.value = go
    m.shared.uReveal.value = s.done ? end : Math.max(end, s.reveal)
    m.shared.uSweep.value = ((t * 2.6) % 24) + 0.5
    m.cloud.uniforms.uIntro.value = s.cloud
    m.drone.uniforms.uOn.value = 1 - droneAway.v
    if (cloud.current) cloud.current.visible = !s.done

    // The camera: down the road with the scroll, a breath of sway, and a lean toward the pointer.
    ptr.current.lerp(target.current, 1 - Math.exp(-2.5 * dt))
    const lean = 1 - 0.5 * go
    camera.position.set(
      DIVE.x * go + ptr.current.x * 0.075 * lean - 0.1 * s.back,
      DIVE.y * go + (ptr.current.y + 1) * 0.02 * lean + 0.008 * (1 + Math.sin(t * 0.7)) + 0.05 * s.back,
      DIVE.z * go - 1.3 * s.back,
    )
    camera.updateMatrixWorld()

    // How far that moved the person on screen, for the lidar that is drawn on him.
    const px = (FOCAL * size.height) / PERSON_Z
    heroDive.dx = -camera.position.x * px
    heroDive.dy = camera.position.y * px

    // Flight plan, markers and their labels: shown once scanned, gone before the camera passes them.
    const show = s.plan * (1 - THREE.MathUtils.smoothstep(p, 0.12, 0.4))
    m.path.opacity = s.plan * (1 - THREE.MathUtils.smoothstep(p, 0.5, 0.8)) * 0.95
    m.path.dashOffset = -t * 0.12
    m.poles.opacity = show
    feet.current.forEach((f, i) => {
      if (!f) return
      const beat = (t * 0.45 + i * 0.33) % 1
      f.scale.setScalar(0.05 + beat * 0.13)
      ;(f.material as THREE.MeshBasicMaterial).opacity = (1 - beat) * show
    })
    tops.current.forEach((w, i) => {
      const el = labels.current?.[i]
      if (!el) return
      v.copy(w).project(camera)
      el.style.transform = `translate3d(${((v.x * 0.5 + 0.5) * size.width).toFixed(1)}px, ${((-v.y * 0.5 + 0.5) * size.height).toFixed(1)}px, 0)`
      el.style.opacity = show.toFixed(3)
    })
  })

  return (
    <>
      <mesh geometry={geo.sky} material={m.sky} frustumCulled={false} renderOrder={0} />
      <mesh geometry={geo.map} material={m.map} frustumCulled={false} renderOrder={1} />
      <mesh geometry={geo.plate} material={m.plate} frustumCulled={false} renderOrder={2} />
      <primitive object={lines[0]} renderOrder={3} />
      <primitive object={lines[1]} renderOrder={3} />
      <lineSegments geometry={geo.poles} material={m.poles} frustumCulled={false} renderOrder={4} />
      {MARKERS.map((k, i) => (
        <mesh key={k.x} ref={(el) => { feet.current[i] = el }} geometry={geo.rings} frustumCulled={false} renderOrder={4}>
          <meshBasicMaterial color="#8f223a" transparent depthTest={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
      <points ref={cloud} geometry={geo.cloud} material={m.cloud} frustumCulled={false} renderOrder={5} />
      <mesh geometry={geo.drone} material={m.drone} frustumCulled={false} renderOrder={6} />
      <mesh geometry={geo.person} material={m.person} frustumCulled={false} renderOrder={7} />
    </>
  )
}

export default function HeroScene({ active, ...rest }: HeroSceneProps) {
  return (
    <Canvas
      className="!absolute inset-0"
      dpr={[1, 1.5]}
      flat
      frameloop={active ? 'always' : 'never'}
      resize={{ offsetSize: true }}
      camera={{ manual: true, position: [0, 0, 0] }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <World {...rest} />
    </Canvas>
  )
}

