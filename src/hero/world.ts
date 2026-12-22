// The space behind the hero photo. The photo was taken from about eye height, and its
// depth map is linear down the road, so a ground plane and a horizon can be read off it:
// every pixel then has a real place in front of the camera, and the camera can move.
//
// The camera stands at the origin, level, looking along -z. (u, v) are fractions of
// the photo, v down; u < 0 is the ground to the left of it, where the map is.
import * as THREE from 'three'
import { heightAt, TILE } from '../scenes/terrain'

export const ASPECT = 3 / 4
export const HORIZON = 0.432 // v of the horizon in the photo
export const VANISH = 0.245 // u where the road meets it: the way in
export const FOCAL = 0.8 // focal length, in photo heights
export const EYE = 1.5 // camera height, metres
/** depth map value -> v below the horizon that ground at that depth has. */
export const DEPTH_ZERO = 0.015
export const DEPTH_SLOPE = 1.72

/** x per metre of depth, and y per metre of depth, of the ray through (u, v). */
export const rayX = (u: number) => ((u - VANISH) * ASPECT) / FOCAL
export const rayY = (v: number) => (HORIZON - v) / FOCAL
export const groundZ = (v: number) => (EYE * FOCAL) / Math.max(0.004, v - HORIZON)

// Relief: flat along the photo, rising to the left of it and into the distance.
const SCALE = 1.15
const RELIEF = 1.55
const EDGE = VANISH * (ASPECT / FOCAL)
const OFF = [11.5, 31] as const

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Height of the map's ground at a world position. */
export function mapY(x: number, z: number): number {
  const far = -z
  const rise = smooth(0.1, 5.5, -x - EDGE * far) * smooth(1.2, 14, far)
  return -EYE + rise * RELIEF * heightAt(x * SCALE + OFF[0], z * SCALE + OFF[1])
}

export const MAP_GLSL = /* glsl */ `
  uniform sampler2D uH;
  float mapY(vec2 p) {
    float far = -p.y;
    float rise = smoothstep(0.1, 5.5, -p.x - ${EDGE.toFixed(4)} * far) * smoothstep(1.2, 14.0, far);
    return ${(-EYE).toFixed(3)} + rise * ${RELIEF.toFixed(3)} * texture2D(uH, (p * ${SCALE.toFixed(3)} + vec2(${OFF[0].toFixed(2)}, ${OFF[1].toFixed(2)})) / ${TILE.toFixed(1)}).r;
  }
`

/** The first ground the ray through (u, v) meets. */
export function onMap(u: number, v: number, out = new THREE.Vector3()): THREE.Vector3 {
  const [kx, ky] = [rayX(u), rayY(v)]
  let z = 1.2
  while (z < 60 && ky * z > mapY(kx * z, -z)) z += 0.04
  return out.set(kx * z, mapY(kx * z, -z), -z)
}
