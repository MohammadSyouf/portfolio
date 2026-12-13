// Where the hero photo is on screen right now. The photo fills its frame the way CSS `object-fit: cover`
// does, so it is cropped when the frame is not the photo's shape, and the CSS hero also moves and scales
// the person's layer a little for the parallax. Anything that has to sit on the person (the lidar's returns,
// the keep-out around him) maps through this, not through the frame's own box.
import meta from '../generated/hero-layers.json'

const ASPECT = meta.width / meta.height

export type Frame = { left: number; top: number; width: number; height: number; right: number; bottom: number }

export function photoFrame(): Frame | null {
  const panel = document.querySelector<HTMLElement>('.hero-panel')
  if (!panel) return null
  // The CSS hero's person layer carries the parallax transform; the WebGL hero has no such image.
  const el = panel.querySelector<HTMLElement>('img[src*="person"]') ?? panel
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return null
  let w = r.width
  let h = r.height
  if (w / h > ASPECT) h = w / ASPECT
  else w = h * ASPECT
  const left = r.left + (r.width - w) / 2
  const top = r.top + (r.height - h) / 2
  return { left, top, width: w, height: h, right: left + w, bottom: top + h }
}
