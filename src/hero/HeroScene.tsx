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
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { droneAway, dronePos, heroDive } from '../lib/droneAway'
import Aircraft from '../scenes/Aircraft'
import { Studio } from '../scenes/kit'
import { heightTexture } from '../scenes/terrain'
import { crack, heroUrls } from './layers'
import { ASPECT, DEPTH_SLOPE, DEPTH_ZERO, EYE, FOCAL, groundZ, HORIZON, MAP_GLSL, mapY, onMap, rayX, rayY, VANISH } from './world'


export type HeroSceneProps = {
  active: boolean // false when off-screen: the render loop stops
  /** The labels of the stops; the scene places them. */
  labels: RefObject<(HTMLElement | null)[]>
  onReady: () => void
  onSettled: () => void
  onLost: () => void
}

const GRID = { x: 180, y: 240 } // point-cloud resolution
const LEFT = -2.7 // how far the map runs, in photo widths left of the photo
const PERSON_Z = groundZ(0.985) // where his feet are
const DRONE_Z = 3.4

/* The way in: camera depth against scroll. It slows at each stop and moves on between them. */
const WAY: [number, number][] = [
  [0, 0],
  [0.17, 0.55],
  [0.38, 2.75],
  [0.52, 3.2],
  [0.72, 5.55],
  [0.88, 6.1],
  [1, 6.6],
]
function wayIn(p: number): number {
  let i = 0
  while (i < WAY.length - 2 && p > WAY[i + 1][0]) i++
  const slope = (a: number, b: number) => (WAY[b][1] - WAY[a][1]) / (WAY[b][0] - WAY[a][0])
  const tan = (k: number) => (k === 0 ? 1.2 : k === WAY.length - 1 ? slope(k - 1, k) : Math.min(slope(k - 1, k), slope(k, k + 1)))
  const [x0, y0] = WAY[i]
  const [x1, y1] = WAY[i + 1]
  const h = x1 - x0
  const t = Math.min(1, Math.max(0, (p - x0) / h))
  const [t2, t3] = [t * t, t * t * t]
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * tan(i) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * tan(i + 1)
}

/** The stops: how far down the road each stands, and where it is on arrival (0 the window's left edge, 1 the photo). */
const STOPS = [
  { z: 2.7, seen: 2.2, at: 0.45 },
  { z: 5.75, seen: 2.9, at: 0.47 },
  { z: 8.6, seen: 2.95, at: 0.47 },
]
const NEAR = 2.9 // a label is full size at this distance
const LIFT = 0.12 // how high over the ground a label starts, metres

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
    float eye = length(vW - cameraPosition);
    float ring = exp(-pow((d - uSweep) / (0.03 + 0.03 * eye), 2.0)) + 0.35 * exp(-max(uSweep - d, 0.0) * 1.1) * step(d, uSweep);
    col = mix(col, uSignal, ring * 0.24 * edge * calm * smoothstep(1.6, 4.0, eye) * (1.0 - smoothstep(9.0, 20.0, d)));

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

/* ---------- what is drawn at the stops ---------- */

const flatVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

/* 1 kHz: a scope trace. Grey, what the sensors say; red, the fused output, running through it. */
const signalFrag = /* glsl */ `
  precision highp float;
  uniform float uOn, uTime;
  varying vec2 vUv;
  float h1(float n) { return fract(sin(mod(n, 613.0) * 12.9898) * 43758.5453); }
  float truth(float x) { return 0.5 + 0.2 * sin(x * 5.0) + 0.1 * sin(x * 11.3 + 1.0); }
  float raw(float x) {
    float k = x * 26.0;
    float i = floor(k);
    return truth(x) + (mix(h1(i), h1(i + 1.0), smoothstep(0.0, 1.0, fract(k))) - 0.5) * 0.42;
  }
  float trace(float y, float x, float f0, float f1, float dx, float w) {
    float slope = (f1 - f0) / dx * fwidth(vUv.x) / fwidth(vUv.y);
    return 1.0 - smoothstep(w, w + 1.0, abs(y - f0) / fwidth(vUv.y) / sqrt(1.0 + slope * slope));
  }
  void main() {
    float x = vUv.x * 2.2 + uTime * 0.35;
    float dx = 0.004;
    float grey = trace(vUv.y, x, raw(x), raw(x + dx), dx * 0.4545, 0.4);
    float red = trace(vUv.y, x, truth(x), truth(x + dx), dx * 0.4545, 1.3);
    float base = (1.0 - smoothstep(0.5, 1.5, vUv.y / fwidth(vUv.y))) * 0.5;
    float tick = (1.0 - smoothstep(0.3, 1.2, abs(fract(vUv.x * 20.0 - 0.5) - 0.5) / fwidth(vUv.x * 20.0))) * step(vUv.y, 0.07) * 0.6;
    vec3 col = mix(vec3(0.28, 0.29, 0.35), vec3(0.56, 0.13, 0.23), red);
    float ends = smoothstep(0.0, 0.04, vUv.x) * (1.0 - smoothstep(0.7, 1.0, vUv.x));
    gl_FragColor = vec4(col, max(max(grey * 0.55, red), max(base, tick)) * ends * uOn);
  }
`

/* 20+ h: the aircraft's trail round its turn. */
const orbitFrag = /* glsl */ `
  precision highp float;
  uniform float uOn, uTurn;
  varying vec2 vUv;
  void main() {
    vec2 p = (vUv - 0.5) * 2.9;
    float r = length(p);
    float w = fwidth(r);
    float line = 1.0 - smoothstep(0.8, 1.9, abs(r - 1.05) / w);
    float a = atan(-p.y, p.x);
    float behind = fract((a - uTurn) / 6.28318);
    gl_FragColor = vec4(0.56, 0.13, 0.23, line * (0.12 + 0.88 * pow(1.0 - behind, 1.5)) * uOn);
  }
`

/* < 15 m: the error circle, and fixes landing inside it. */
const fixFrag = /* glsl */ `
  precision highp float;
  uniform float uOn, uTime;
  varying vec2 vUv;
  float h1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  void main() {
    vec2 p = (vUv - 0.5) * 2.3;
    float r = length(p);
    float w = fwidth(r);
    float a = atan(p.y, p.x);
    float edge = 1.0 - smoothstep(1.0, 2.1, abs(r - 1.0) / w);
    float inner = (1.0 - smoothstep(0.4, 1.4, abs(r - 0.5) / w)) * step(0.5, fract(a * 6.3662)) * 0.6;
    float fill = 0.1 * (1.0 - smoothstep(0.98, 1.0, r));
    vec2 q = abs(p) / fwidth(p);
    float cross = (1.0 - smoothstep(0.4, 1.4, min(q.x, q.y))) * step(r, 1.12) * 0.35;
    float dots = 0.0;
    for (int i = 0; i < 22; i++) {
      float n = float(i);
      float life = uTime * 0.16 + n / 22.0;
      float k = floor(life);
      float age = fract(life);
      float an = h1(n + k * 7.3) * 6.28318;
      // Errors bunch toward the middle, as real ones do.
      float rr = pow(h1(n * 3.1 + k * 5.7), 0.75) * 0.86;
      float d = length(p - vec2(cos(an), sin(an)) * rr);
      dots = max(dots, (1.0 - smoothstep(0.026, 0.026 + w, d)) * (1.0 - age));
      dots = max(dots, (1.0 - smoothstep(0.6, 1.8, abs(d - age * 0.9 - 0.03) / w)) * (1.0 - smoothstep(0.0, 0.14, age)));
    }
    gl_FragColor = vec4(0.56, 0.13, 0.23, max(max(max(edge, inner), max(cross, fill)), dots) * uOn);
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

/** A label's own size, unscaled, and the parts the scene moves. */
function measure(el: HTMLElement) {
  const box = el.querySelector<HTMLElement>('[data-stop]')
  const story = el.querySelector<HTMLElement>('[data-here]')
  return { w: box?.offsetWidth ?? 0, h: box?.offsetHeight ?? 0, story: (story?.offsetHeight ?? 0) + 12, pole: el.querySelector<HTMLElement>('[data-pole]') }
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
    return {
      shared,
      sky: mat(skyVert, skyFrag, { uSky: { value: skyPlate } }, false),
      map: mat(mapVert, mapFrag, { uLow: raw('#b7b0a7'), uMid: raw('#cbc2b6'), uHigh: raw('#eceef2'), uLine: raw('#484959'), uHaze: raw('#cdd3de'), uSignal: raw('#8f223a') }, false),
      plate: mat(plateVert, plateFrag, { uPlate: { value: plate }, uSkyMask: { value: skyMask } }, false),
      person: mat(cutVert, cutFrag, { uMap: { value: person }, uOn: { value: 1 } }, false),
      drone: mat(cutVert, cutFrag, { uMap: { value: drone }, uOn: { value: 1 } }, false),
      cloud: mat(pointsVert, pointsFrag, { uColor: { value: photo }, uDepth: { value: depthFull }, uIntro: { value: 0 }, uSize: { value: 2 } }, false),
      path,
      signal: mat(flatVert, signalFrag, { uOn: { value: 0 } }, false),
      orbit: mat(flatVert, orbitFrag, { uOn: { value: 0 }, uTurn: { value: 0 } }, false),
      fix: mat(flatVert, fixFrag, { uOn: { value: 0 } }, false),
    }
  }, [textures])
  // The map hides what is behind its own hills.
  useEffect(() => {
    m.map.depthTest = true
    m.map.depthWrite = true
  }, [m])

  const geo = useMemo(
    () => ({ sky: new THREE.PlaneGeometry(2, 2), map: mapGeometry(), plate: plateGeometry(), person: frameAt(PERSON_Z), drone: frameAt(DRONE_Z), cloud: cloudGeometry(), signal: new THREE.PlaneGeometry(1.9, 0.42).translate(0.97, 0.3, 0), orbit: new THREE.PlaneGeometry(2.9, 2.9).rotateX(-Math.PI / 2), fix: new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), rings: new THREE.RingGeometry(0.75, 1, 40).rotateX(-Math.PI / 2) }),
    [],
  )

  // The photo's frame on the canvas: full height, against the right edge (index.css: .hero-panel).
  const pw = size.height * ASPECT
  const left = size.width - pw
  const spot = useRef<THREE.Vector3[]>([])
  const stops = useRef<(THREE.Group | null)[]>([])
  const feet = useRef<(THREE.Mesh | null)[]>([])
  const plane = useRef<THREE.Group>(null)
  const sky = useRef(0) // how much of the aircraft is there, 0..1
  const intro = useRef({ right: 0, bottom: 0 }) // the introduction's edges, px
  const boxes = useRef<ReturnType<typeof measure>[]>([])
  const prop = useRef<THREE.Group>(null)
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
      intro.current = { right: right + 16, bottom: copy.offsetTop + copy.offsetHeight }
      m.shared.uText.value.set((right - left) / pw, (copy.offsetTop + copy.offsetHeight) / size.height)
    }
    m.cloud.uniforms.uSize.value = Math.max(1.5, (pw / GRID.x) * dpr * 1.15)
    m.path.resolution.set(size.width, size.height)

    // The stops, and the flight plan through them to the skyline.
    boxes.current = []
    const spots = STOPS.map((k2, i) => {
      const x = rayX((k2.at * left) / pw - left / pw) * k2.seen
      const p = new THREE.Vector3(x, mapY(x, -k2.z), -k2.z)
      stops.current[i]?.position.copy(p)
      return p
    })
    spot.current = spots
    const lay = (pts: THREE.Vector3[]) =>
      new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(320).flatMap((p) => [p.x, Math.max(p.y, mapY(p.x, p.z)) + 0.015, p.z])
    const [a, b, c] = spots
    const plan = [new THREE.Vector3(a.x + 0.25, -EYE, -0.9), a, b, c, onMap(0.08, 0.5), onMap(0.2, 0.462), onMap(VANISH - 0.01, 0.447)]
    const road = [...crack.map(([x, y]) => onMap(x, y)).reverse(), onMap(0.3, 0.5), onMap(0.265, 0.462), onMap(VANISH + 0.005, 0.447)]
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
  const [settled, setSettled] = useState(false) // the aircraft is built only then, not during the scan
  const scan = useRef({ reveal: 1.3, cloud: 0, back: 1, plan: 0, done: false })
  useEffect(() => {
    onReady()
    const s = scan.current
    const end = -left / pw - 0.25
    const tl = gsap.timeline({
      onComplete: () => {
        s.done = true
        setSettled(true)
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
      for (const x of [m.sky, m.map, m.plate, m.person, m.drone, m.cloud, m.path, m.signal, m.orbit, m.fix]) x.dispose()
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
    const s = scan.current
    const end = -left / pw - 0.25
    const p = heroDive.v
    const depth = wayIn(p)
    const go = depth / WAY[WAY.length - 1][1]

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
      -0.4 * go + ptr.current.x * 0.075 * lean - 0.1 * s.back,
      0.3 * go + (ptr.current.y + 1) * 0.02 * lean + 0.008 * (1 + Math.sin(t * 0.7)) + 0.05 * s.back,
      -depth - 1.3 * s.back,
    )
    camera.updateMatrixWorld()

    // How far that moved the person on screen, for the lidar that is drawn on him.
    const px = (FOCAL * size.height) / PERSON_Z
    heroDive.dx = -camera.position.x * px
    heroDive.dy = camera.position.y * px

    // The flight plan, shown once scanned, gone as the haze comes up.
    m.path.opacity = s.plan * (1 - THREE.MathUtils.smoothstep(p, 0.84, 0.97)) * 0.95
    m.path.dashOffset = -t * 0.12

    heroDive.skyline = HORIZON * size.height

    // The stops. Far off, a label is only its figure; closer, it gains its name, then its story.
    let guide = 0
    let gx = 0
    let gy = 0
    spot.current.forEach((w, i) => {
      const away = -w.z - depth // metres still to go
      const near = (1 - THREE.MathUtils.smoothstep(away, 3.4, 4.2)) * (i ? 1 : THREE.MathUtils.smoothstep(p, 0.04, 0.1))
      const here = (1 - THREE.MathUtils.smoothstep(away, 3.5, 4.4)) * THREE.MathUtils.smoothstep(p, 0.05, 0.13)
      const gone = THREE.MathUtils.smoothstep(away, 1.15, 1.75)
      const on = s.plan * gone * (1 - THREE.MathUtils.smoothstep(p, 0.88, 0.98))
      const f = feet.current[i]
      if (f) {
        const beat = (t * 0.45 + i * 0.33) % 1
        f.scale.setScalar(0.06 + beat * 0.16)
        ;(f.material as THREE.MeshBasicMaterial).opacity = (1 - beat) * on
      }
      ;[m.signal, m.orbit, m.fix][i].uniforms.uOn.value = on * (i === 0 ? THREE.MathUtils.smoothstep(p, 0.03, 0.12) : 1)
      const el = labels.current?.[i]
      if (!el) return
      const box = (boxes.current[i] ??= measure(el))
      v.set(w.x, w.y, w.z).project(camera)
      const x = (v.x * 0.5 + 0.5) * size.width
      const foot = (-v.y * 0.5 + 0.5) * size.height
      // Full size on arrival, small with distance; the first one waits small under the text.
      const k = THREE.MathUtils.clamp(NEAR / Math.max(0.4, away), 0.34, 1.2) * (i ? 1 : THREE.MathUtils.lerp(0.55, 0.95, THREE.MathUtils.smoothstep(p, 0.02, 0.13)))
      const lift = (LIFT * FOCAL * size.height) / Math.max(0.4, away) + here * box.story * k
      const y = foot - lift
      // Never over the introduction, nor half off the window.
      const clear = x - box.w * k > intro.current.right || y - box.h * k > intro.current.bottom ? 1 : THREE.MathUtils.smoothstep(p, 0.08, 0.15)
      const inside = THREE.MathUtils.smoothstep(x - box.w * k * 0.5, 20, 110)
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${k.toFixed(3)})`
      el.style.opacity = (on * clear * inside).toFixed(3)
      if (box.pole) box.pole.style.height = `${(box.h + lift / k).toFixed(1)}px`
      for (const n of el.querySelectorAll<HTMLElement>('[data-near]')) n.style.opacity = near.toFixed(2)
      for (const n of el.querySelectorAll<HTMLElement>('[data-here]')) n.style.opacity = here.toFixed(2)
      // The drone hovers over the label of the stop being visited.
      const at = here * gone * inside
      if (at > guide) {
        guide = at
        gx = Math.max(150, x - box.w * k * 0.62) + 34 * Math.sin(t * 0.8)
        gy = y - box.h * k - dronePos.w * 0.42 - 22 + 8 * Math.sin(t * 1.3)
      }
    })
    if (guide > 0) {
      heroDive.gx = gx
      heroDive.gy = gy
    }
    // Between stops it flies on to the next one; it is let go when the camera arrives in the haze.
    heroDive.g = THREE.MathUtils.smoothstep(p, 0.05, 0.12)

    // The aircraft over the second stop: a level turn, banked, its trail behind it.
    const a = -t * 0.55
    m.orbit.uniforms.uTurn.value = a
    if (plane.current) {
      // It flies above eye level, so it is always over the skyline, and it is only there while
      // the drone is wholly under it (at rest the drone has the sky to itself).
      const under = dronePos.y - dronePos.w * 0.325 - heroDive.skyline
      const room = THREE.MathUtils.smoothstep(under, 0, 10) * THREE.MathUtils.smoothstep(p, 0.08, 0.16)
      if (s.done) sky.current = Math.min(room, THREE.MathUtils.damp(sky.current, room, 5, Math.min(delta, 0.25)))
      m.orbit.uniforms.uOn.value *= sky.current
      plane.current.visible = m.orbit.uniforms.uOn.value > 0.02
      plane.current.scale.setScalar(Math.max(0.001, 0.44 * sky.current))
      plane.current.position.set(Math.cos(a) * 1.05, 0.05 * Math.sin(t * 0.9), Math.sin(a) * 1.05)
      plane.current.rotation.set(0, Math.PI - a, 0)
      plane.current.rotateZ(-0.42)
    }
    if (prop.current) prop.current.rotation.z += dt * 34
  })

  return (
    <>
      <mesh geometry={geo.sky} material={m.sky} frustumCulled={false} renderOrder={0} />
      <mesh geometry={geo.map} material={m.map} frustumCulled={false} renderOrder={1} />
      <mesh geometry={geo.plate} material={m.plate} frustumCulled={false} renderOrder={2} />
      <primitive object={lines[0]} renderOrder={3} />
      <primitive object={lines[1]} renderOrder={3} />
      {settled && <Studio intensity={0.7} />}
      {STOPS.map((k, i) => (
        <group key={k.z} ref={(el) => { stops.current[i] = el }}>
          <mesh ref={(el) => { feet.current[i] = el }} geometry={geo.rings} position-y={0.012} frustumCulled={false} renderOrder={4}>
            <meshBasicMaterial color="#8f223a" transparent depthTest={false} side={THREE.DoubleSide} />
          </mesh>
          {i === 0 && <mesh geometry={geo.signal} material={m.signal} frustumCulled={false} renderOrder={4} />}
          {i === 1 && (
            <group position={[1.3, 2.2, -0.35]}>
              <mesh geometry={geo.orbit} material={m.orbit} frustumCulled={false} renderOrder={4} />
              <group ref={plane} scale={0.001}>{settled && <Aircraft prop={prop} layer={5} />}</group>
            </group>
          )}
          {i === 2 && <mesh geometry={geo.fix} material={m.fix} position={[1.05, 0.02, 0.1]} frustumCulled={false} renderOrder={4} />}
        </group>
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

