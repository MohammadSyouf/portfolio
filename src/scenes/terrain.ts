// The ground under the About flight: one tileable height map, read by the shader
// (to draw it) and by the page (to put things on it).
import * as THREE from 'three'

const N = 320
export const TILE = 44 // world units before the ground repeats
const HEIGHT = 2.1

let heights: Float32Array | null = null

function build(): Float32Array {
  // Periodic gradient noise, five octaves; ridged on the low ones for valleys and crests.
  const perm = new Uint8Array(256)
  let seed = 41
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 256; i++) perm[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[perm[i], perm[j]] = [perm[j], perm[i]]
  }
  const gx = new Float32Array(256)
  const gy = new Float32Array(256)
  for (let i = 0; i < 256; i++) {
    const a = rnd() * Math.PI * 2
    gx[i] = Math.cos(a)
    gy[i] = Math.sin(a)
  }
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const noise = (x: number, y: number, period: number, salt: number) => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const dot = (cx: number, cy: number) => {
      const h = perm[(perm[(cx % period) & 255] + (cy % period) + salt) & 255]
      return gx[h] * (x - cx) + gy[h] * (y - cy)
    }
    const u = fade(xf)
    const a = dot(xi, yi) + u * (dot(xi + 1, yi) - dot(xi, yi))
    const b = dot(xi, yi + 1) + u * (dot(xi + 1, yi + 1) - dot(xi, yi + 1))
    return a + fade(yf) * (b - a)
  }
  const out = new Float32Array(N * N)
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      let h = 0
      let amp = 0.62
      let f = 5
      for (let o = 0; o < 5; o++) {
        const n = noise((i / N) * f, (j / N) * f, f, o * 37)
        h += amp * (o < 2 ? 0.55 - Math.abs(n) * 1.5 : n)
        amp *= 0.46
        f *= 2
      }
      out[j * N + i] = Math.max(0, h * 1.5 + 0.18) * HEIGHT
    }
  }
  return out
}

const data = () => (heights ??= build())

export function heightTexture(): THREE.DataTexture {
  const h = data()
  const half = new Uint16Array(h.length)
  for (let i = 0; i < h.length; i++) half[i] = THREE.DataUtils.toHalfFloat(h[i])
  const t = new THREE.DataTexture(half, N, N, THREE.RedFormat, THREE.HalfFloatType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

/** Ground height at a world position (the same bilinear read the shader does). */
export function heightAt(x: number, z: number): number {
  const h = data()
  const u = (x / TILE) * N - 0.5
  const v = (z / TILE) * N - 0.5
  const i = Math.floor(u)
  const j = Math.floor(v)
  const fu = u - i
  const fv = v - j
  const at = (a: number, b: number) => h[(((b % N) + N) % N) * N + (((a % N) + N) % N)]
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv
}
