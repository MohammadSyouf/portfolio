// Layer metadata produced by tools/make_layers.py, plus the hand-traced crack.
import meta from '../generated/hero-layers.json'
import { asset } from '../lib/env'

export type HeroLayers = {
  width: number
  height: number
  person: { bbox: number[]; depth: number }
  drone: { bbox: number[]; depth: number; anchor: number[] }
  leftEdge: { at: number; color: string }[]
}

export const layers = meta as HeroLayers

export const heroUrls = {
  photo: asset('hero/photo.webp'),
  plate: asset('hero/plate.webp'),
  skyPlate: asset('hero/skyplate.webp'),
  person: asset('hero/person.webp'),
  drone: asset('hero/drone.webp'),
  depth: asset('hero/depth.png'),
  depthFull: asset('hero/depth_full.png'),
  sky: asset('hero/sky.png'),
}

// The colour layers also come 640 px wide (tools/make_responsive.py).
export const heroSrcSet = (name: 'photo' | 'plate' | 'person' | 'drone') =>
  `${asset(`hero/${name}-640.webp`)} 640w, ${heroUrls[name]} ${layers.width}w`

// The photo panel's width (index.css: --pw on desktop, full width below).
export const heroSizes = '(min-width: 1024px) min(75vh, 58vw), 100vw'

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const ch = (c: number) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(n >> 16) + 0.7152 * ch((n >> 8) & 255) + 0.0722 * ch(n & 255)
}

function mix(colors: string[]): string {
  const sum = [0, 0, 0]
  for (const c of colors) {
    const n = parseInt(c.slice(1), 16)
    sum[0] += n >> 16
    sum[1] += (n >> 8) & 255
    sum[2] += n & 255
  }
  return `#${sum.map((v) => Math.round(v / colors.length).toString(16).padStart(2, '0')).join('')}`
}

/**
 * CSS gradient that continues the photo's left edge into the page, in three
 * tones: the mean sky above the tree line, the mean road below it, and the
 * horizon between. Sampled stops alone band like smeared pixels, and the dark
 * tree line would put a stripe under the text (ink stays at 5:1 or better).
 */
const edge = layers.leftEdge.filter((s) => luminance(s.color) >= 0.25)
const horizon = layers.leftEdge.find((s) => luminance(s.color) < 0.25)?.at ?? 0.42
const skyTone = mix(edge.filter((s) => s.at < horizon).map((s) => s.color))
const roadTone = mix(edge.filter((s) => s.at > horizon).map((s) => s.color))
export const leftEdgeGradient = `linear-gradient(to bottom, ${layers.leftEdge[0].color} 0%, ${skyTone} ${(
  (horizon - 0.1) * 100
).toFixed(1)}%, ${roadTone} ${((horizon + 0.08) * 100).toFixed(1)}%, ${roadTone} 100%)`

// The asphalt crack, hand-traced on the photo (x, y as fractions of the frame,
// y down). The flight path leaves the drone and follows it toward the viewer.
export const crack: [number, number][] = [
  [0.33, 0.56],
  [0.355, 0.61],
  [0.35, 0.66],
  [0.335, 0.73],
  [0.35, 0.775],
  [0.385, 0.8],
  [0.43, 0.835],
  [0.465, 0.87],
  [0.49, 0.93],
  [0.5, 1.0],
]
