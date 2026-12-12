// The drone in the photo follows the reader down the page. At the top it sits
// exactly on the hero's drone; on the first scroll it lifts off the photo, flies
// left across the sky field while shrinking, and joins the waypoint rail. From
// there its height is how far down the page you are, with a dashed red trail
// behind it, and it lands at the last waypoint. Desktop only (the rail is
// hidden below lg) and off with reduced motion, where the photo stays as is.
import { useEffect, useRef } from 'react'
import mini from '../generated/drone-mini.json'
import { asset } from '../lib/env'
import { setDroneAway } from '../lib/droneAway'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'

const END_W = 56 // width on the rail, px
const RAIL_X = 29 // centre of the rail line, px from the left edge
const ASPECT = mini.height / mini.width

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

export default function DroneCompanion({ sections }: { sections: boolean }) {
  const { motion } = useCapabilities()
  const drone = useRef<HTMLDivElement>(null)
  const lean = useRef<HTMLDivElement>(null)
  const trail = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!motion || !drone.current || !lean.current || !trail.current) return
    const mq = window.matchMedia('(min-width: 1024px)')
    // Start (on the photo's drone, in viewport px at scroll 0) and the rail ends.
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
      const dots = document.querySelectorAll<HTMLElement>('nav[aria-label="Sections"] li > a > span:first-child')
      if (dots.length >= 2) {
        const a = dots[0].getBoundingClientRect()
        const b = dots[dots.length - 1].getBoundingClientRect()
        y0 = a.top + a.height / 2
        y1 = b.top + b.height / 2
        if (trail.current) {
          trail.current.style.top = `${y0}px`
        }
      }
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
      const x = lerp(sx, RAIL_X, e)
      const y = lerp(sy, railY, e) - 80 * Math.sin(Math.PI * t) // a lift on the way
      const w = lerp(sw, END_W, e)

      setX(x)
      setY(y)
      setSX(w / sw)
      setSY(w / sw)
      // It takes over from the photo's drone over the first few pixels.
      setOp(clamp01(raw / 30))
      setDroneAway(clamp01((raw - 20) / 30))
      // Leans into the flight: left on the way over, then with the scroll speed.
      const v = ss - prev
      const target = -12 * Math.sin(Math.PI * t) + Math.max(-10, Math.min(10, v * 0.35)) * e
      rot += (target - rot) * 0.15
      setLean(rot)
      // The trail grows once it is on the rail.
      setTrailH(Math.max(0, y - y0) * e)
      setTrailO(clamp01(raw / 30) * e)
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
        style={{ left: RAIL_X, top: 0, height: 0 }}
      />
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
