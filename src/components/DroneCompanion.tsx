// The drone in the photo follows the reader down the page. At the top it sits
// exactly on the hero's drone; on the first scroll it lifts off the photo, flies
// left across the sky field while shrinking, and settles beside the waypoint
// rail. From there its height is how far down the page you are, with a dashed
// red trail behind it, and in each section it flies a different mode (hold,
// position, orbit, mission, figure-8) before it lands at the last waypoint.
// Desktop only (the rail is hidden below lg) and off with reduced motion, where
// the photo stays as is.
import { useEffect, useRef } from 'react'
import mini from '../generated/drone-mini.json'
import { asset } from '../lib/env'
import { setDroneAway } from '../lib/droneAway'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'

const END_W = 78 // width beside the rail, px
const X = 62 // centre of its lane in the left margin, px from the left edge
const ASPECT = mini.height / mini.width

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
// What it flies in each section: a name for the readout and a motion in px.
type Mode = 'HOLD' | 'POSITION' | 'ORBIT' | 'MISSION' | 'FIGURE-8' | 'LAND'
const MODE_OF: Record<string, Mode> = {
  top: 'HOLD',
  about: 'POSITION',
  skills: 'ORBIT',
  experience: 'MISSION',
  projects: 'FIGURE-8',
  contact: 'LAND',
}
const HOPS: [number, number][] = [[0, -24], [14, -4], [-6, 20], [-14, 2]]
function motionOf(mode: Mode, t: number): [number, number] {
  switch (mode) {
    case 'HOLD':
      return [3 * Math.sin(t * 0.7) + 1.5 * Math.sin(t * 1.9), 3 * Math.sin(t * 1.1)]
    case 'POSITION':
      return [14 * Math.sin(t * 0.45), 4 * Math.sin(t * 0.9)]
    case 'ORBIT':
      return [14 * Math.cos(t * 0.9), 11 * Math.sin(t * 0.9)]
    case 'MISSION': {
      const h = HOPS[Math.floor(t / 1.7) % HOPS.length]
      return [h[0], h[1]]
    }
    case 'FIGURE-8':
      return [14 * Math.sin(t * 0.8), 12 * Math.sin(t * 1.6)]
    case 'LAND':
      return [0, 16]
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export default function DroneCompanion({ sections }: { sections: boolean }) {
  const { motion } = useCapabilities()
  const drone = useRef<HTMLDivElement>(null)
  const lean = useRef<HTMLDivElement>(null)
  const trail = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!motion || !drone.current || !lean.current || !trail.current || !tag.current) return
    const mq = window.matchMedia('(min-width: 1024px)')
    // Start (on the photo's drone, in viewport px at scroll 0) and the top and bottom of its path.
    let sx = 0
    let sy = 0
    let sw = 200
    let y0 = 0
    let y1 = 0
    const measure = () => {
      const panel = document.querySelector<HTMLElement>('.hero-panel')
      if (panel) {
        const r = panel.getBoundingClientRect()
        const [bx0, by0, bx1, by1] = mini.bbox
        sx = r.left + window.scrollX + ((bx0 + bx1) / 2) * r.width
        sy = r.top + window.scrollY + ((by0 + by1) / 2) * r.height
        sw = (bx1 - bx0) * r.width
      }
      // It travels most of the screen's height: from 14% to 84% of it.
      y0 = window.innerHeight * 0.14
      y1 = window.innerHeight * 0.84
      if (trail.current) trail.current.style.top = `${y0}px`
    }
    measure()
    window.addEventListener('resize', measure)
    document.fonts?.ready.then(measure)

    const el = drone.current
    gsap.set(el, { width: sw, xPercent: -50, yPercent: -50, transformOrigin: '50% 50%' })
    const setX = gsap.quickSetter(el, 'x', 'px')
    const setY = gsap.quickSetter(el, 'y', 'px')
    const setSX = gsap.quickSetter(el, 'scaleX')
    const setSY = gsap.quickSetter(el, 'scaleY')
    const setOp = gsap.quickSetter(el, 'opacity')
    const setLean = gsap.quickSetter(lean.current, 'rotation', 'deg')
    const setTrailH = gsap.quickSetter(trail.current, 'height', 'px')
    const setTrailO = gsap.quickSetter(trail.current, 'opacity')
    const label = tag.current
    const setTagX = gsap.quickSetter(label, 'x', 'px')
    const setTagY = gsap.quickSetter(label, 'y', 'px')
    const setTagO = gsap.quickSetter(label, 'opacity')
    let mode: Mode = 'HOLD'
    let frame = 0
    let ox = 0
    let oy = 0
    let ss = window.scrollY // smoothed scroll
    let rot = 0
    let width = sw

    const tick = () => {
      if (!mq.matches) {
        setOp(0)
        setTrailO(0)
        setDroneAway(0)
        return
      }
      if (width !== sw) {
        width = sw
        gsap.set(el, { width: sw })
      }
      const vh = window.innerHeight
      const raw = window.scrollY
      const prev = ss
      ss += (raw - ss) * 0.2
      if (Math.abs(raw - ss) < 0.05) ss = raw
      const max = Math.max(1, document.documentElement.scrollHeight - vh)
      const p = clamp01(ss / max)
      const railY = lerp(y0, y1, p)

      // Phase A, the first screen of scrolling: leave the photo, fly to the rail.
      const t = clamp01(ss / (vh * 0.9))
      const e = ease(t)
      const x = lerp(sx, X, e)
      const y = lerp(sy, railY, e) - 80 * Math.sin(Math.PI * t) // a lift on the way
      const w = lerp(sw, END_W, e)

      // Which mode it flies depends on the section at the middle of the screen.
      if (frame++ % 6 === 0) {
        for (const id of Object.keys(MODE_OF)) {
          const r = document.getElementById(id)?.getBoundingClientRect()
          if (r && r.top <= vh * 0.5 && r.bottom > vh * 0.5) {
            if (MODE_OF[id] !== mode) {
              mode = MODE_OF[id]
              label.textContent = mode
              label.style.color = mode === 'LAND' ? 'var(--color-cloud-50)' : ''
            }
            break
          }
        }
      }
      const [mx, my] = motionOf(mode, gsap.ticker.time)
      const px = ox
      ox += (mx - ox) * 0.05
      oy += (my - oy) * 0.05
      const bank = Math.max(-12, Math.min(12, (ox - px) * 40))

      setX(x + ox * e)
      setY(y + oy * e)
      setSX(w / sw)
      setSY(w / sw)
      // It takes over from the photo's drone over the first few pixels.
      setOp(clamp01(raw / 30))
      setDroneAway(clamp01((raw - 20) / 30))
      // Leans into the flight: left on the way over, then with the scroll speed.
      const v = ss - prev
      const target = -12 * Math.sin(Math.PI * t) + Math.max(-10, Math.min(10, v * 0.35)) * e + bank * e
      rot += (target - rot) * 0.15
      setLean(rot)
      // The trail grows once it is on the rail.
      setTrailH(Math.max(0, y - y0) * e)
      setTrailO(clamp01(raw / 30) * e)
      // The mode readout sits under the drone.
      setTagX(x + ox * e)
      setTagY(y + oy * e + w * ASPECT * 0.5 + 6)
      // Hidden while the drone passes the waypoint numbers in the middle of the screen.
      setTagO(clamp01((e - 0.6) / 0.4) * clamp01(raw / 30) * clamp01((Math.abs(y + oy * e - vh / 2) - 95) / 40))
    }
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      window.removeEventListener('resize', measure)
      setDroneAway(0)
    }
  }, [motion, sections])

  if (!motion) return null
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[39] hidden lg:block">
      {/* Where it has been: a dashed red line from the first waypoint. */}
      <div
        ref={trail}
        className="absolute w-0 border-l border-dashed border-signal-lift opacity-0"
        style={{ left: X, top: 0, height: 0 }}
      />
      <span
        ref={tag}
        className="readout absolute top-0 left-0 -translate-x-1/2 text-[0.62rem] whitespace-nowrap text-heather-800 opacity-0"
      >
        HOLD
      </span>
      <div ref={drone} className="absolute top-0 left-0 opacity-0" style={{ aspectRatio: `1 / ${ASPECT}` }}>
        <div style={{ animation: 'rn-bob 3.2s ease-in-out infinite' }}>
          <div ref={lean}>
            <img
              src={asset('hero/drone-mini.webp')}
              width={mini.width}
              height={mini.height}
              alt=""
              className="block w-full"
              onError={(e) => (e.currentTarget.style.display = 'none')}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
