// The drone in the photo, alive. Once the hero has resolved it lifts off the
// photo and flies a short mission around the sky field (waypoints drawn as a
// dashed red path), hovering at each one. On the first scroll it leaves the
// mission, flies left across the hero while shrinking and joins the waypoint
// rail; from there its height is how far down the page you are, with a dashed
// trail behind it, and it lands at the last waypoint. Desktop only (the rail is
// hidden below lg) and off with reduced motion, where the photo stays as is.
import { useEffect, useRef } from 'react'
import mini from '../generated/drone-mini.json'
import { asset } from '../lib/env'
import { setDroneAway } from '../lib/droneAway'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'

const END_W = 68 // width on the rail, px
const RAIL_X = 29 // centre of the rail line, px from the left edge
const DRONE_X = 33 // centre of the drone beside it
const LAUNCH_MS = 3800 // the scan has resolved by then
const ASPECT = mini.height / mini.width

// The mission, as fractions of the photo panel: it stays in the sky of the
// photo, clear of the headline, the text and Mohammad's head. The drone starts
// and ends at its place in the photo.
const MISSION: [number, number][] = [
  [0.1, 0.13],
  [0.45, 0.1],
  [0.7, 0.17],
  [0.3, 0.25],
]
const SPEED = 190 // px per second between waypoints
const DWELL = 1.1 // seconds hovering at each

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

type Seg = { a: [number, number]; b: [number, number]; travel: number; n: number }

export default function DroneCompanion({ sections }: { sections: boolean }) {
  const { motion } = useCapabilities()
  const drone = useRef<HTMLDivElement>(null)
  const lean = useRef<HTMLDivElement>(null)
  const trail = useRef<HTMLDivElement>(null)
  const tag = useRef<HTMLSpanElement>(null)
  const route = useRef<SVGPathElement>(null)
  const marks = useRef<SVGPathElement>(null)

  useEffect(() => {
    if (!motion || !drone.current || !lean.current || !trail.current || !tag.current) return
    if (!route.current || !marks.current) return
    const mq = window.matchMedia('(min-width: 1024px)')
    // Home (on the photo's drone, viewport px at scroll 0), its size, the rail ends.
    let sx = 0
    let sy = 0
    let sw = 200
    let y0 = 0
    let y1 = 0
    let segs: Seg[] = []
    let cycle = 1
    const measure = () => {
      const panel = document.querySelector<HTMLElement>('.hero-panel')
      if (panel) {
        const r = panel.getBoundingClientRect()
        const [bx0, by0, bx1, by1] = mini.bbox
        sx = r.left + window.scrollX + ((bx0 + bx1) / 2) * r.width
        sy = r.top + window.scrollY + ((by0 + by1) / 2) * r.height
        sw = (bx1 - bx0) * r.width
        const pts: [number, number][] = [
          [sx, sy],
          ...MISSION.map(([fx, fy]): [number, number] => [r.left + window.scrollX + fx * r.width, r.top + window.scrollY + fy * r.height]),
        ]
        segs = pts.map((a, i) => {
          const b = pts[(i + 1) % pts.length]
          return { a, b, travel: Math.hypot(b[0] - a[0], b[1] - a[1]) / SPEED, n: (i + 1) % pts.length }
        })
        cycle = segs.reduce((t, g) => t + g.travel + DWELL, 0)
        route.current!.setAttribute('d', `M${pts.map((p) => p.join(' ')).join(' L')} Z`)
        marks.current!.setAttribute(
          'd',
          pts.slice(1).map(([x, y]) => `M${x - 6} ${y} a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0`).join(' '),
        )
      }
      const dots = document.querySelectorAll<HTMLElement>('nav[aria-label="Sections"] li > a > span:first-child')
      if (dots.length >= 2) {
        const a = dots[0].getBoundingClientRect()
        const b = dots[dots.length - 1].getBoundingClientRect()
        y0 = a.top + a.height / 2
        y1 = b.top + b.height / 2
        if (trail.current) trail.current.style.top = `${y0}px`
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
    const label = tag.current
    const setTagX = gsap.quickSetter(label, 'x', 'px')
    const setTagY = gsap.quickSetter(label, 'y', 'px')
    const setTagO = gsap.quickSetter(label, 'opacity')
    const path = route.current
    const wps = marks.current

    const t0 = performance.now()
    let launched = -1 // seconds since lift-off, once it has lifted off
    let ss = window.scrollY // smoothed scroll
    let rot = 0
    let width = sw
    let px = sx
    let wp = -1
    let mx = sx
    let my = sy

    const tick = () => {
      if (!mq.matches) {
        setOp(0)
        setTrailO(0)
        setTagO(0)
        path.style.opacity = '0'
        wps.style.opacity = '0'
        setDroneAway(0)
        return
      }
      if (width !== sw) {
        width = sw
        gsap.set(el, { width: sw })
      }
      const vh = window.innerHeight
      const raw = window.scrollY
      const now = performance.now()
      // Lift-off: after the scan has resolved, or at the first scroll.
      if (launched < 0 && (now - t0 > LAUNCH_MS || raw > 4)) launched = now / 1000
      const lift = launched < 0 ? 0 : clamp01((now / 1000 - launched) / 1.2)

      const prevSs = ss
      ss += (raw - ss) * 0.2
      if (Math.abs(raw - ss) < 0.05) ss = raw
      const max = Math.max(1, document.documentElement.scrollHeight - vh)
      const railY = lerp(y0, y1, clamp01(ss / max))

      // The mission: fly each leg, then hover at the waypoint.
      let bank = 0
      if (launched >= 0) {
        let tt = (now / 1000 - launched) % cycle
        for (let i = 0; i < segs.length; i++) {
          const g = segs[i]
          if (tt < g.travel) {
            const u = ease(tt / g.travel)
            mx = lerp(g.a[0], g.b[0], u)
            my = lerp(g.a[1], g.b[1], u)
            bank = Math.max(-10, Math.min(10, (mx - px) * 6))
            if (wp !== -2 - i) {
              wp = -2 - i
              label.textContent = g.n === 0 ? 'MISSION · RETURN' : `MISSION · TO WP ${g.n}`
            }
            break
          }
          tt -= g.travel
          if (tt < DWELL) {
            mx = g.b[0] + 3 * Math.sin(now / 600)
            my = g.b[1] + 3 * Math.sin(now / 420)
            if (wp !== i) {
              wp = i
              label.textContent = g.n === 0 ? 'MISSION · HOME' : `MISSION · WP ${g.n}`
            }
            break
          }
          tt -= DWELL
        }
      }
      px = mx

      // Phase B, the first screen of scrolling: leave the mission, fly to the rail.
      const t = clamp01(ss / (vh * 0.9))
      const e = ease(t)
      const x = lerp(mx, DRONE_X, e)
      const y = lerp(my, railY, e) - 80 * Math.sin(Math.PI * t) // a lift on the way
      const w = lerp(sw * 0.9, END_W, e)

      setX(x)
      setY(y)
      setSX(w / sw)
      setSY(w / sw)
      // It takes over from the photo's drone as it lifts off.
      const op = Math.max(lift, clamp01(raw / 30))
      setOp(op)
      setDroneAway(clamp01((op - 0.3) / 0.4))
      // Leans into the flight: left on the way over, then with the scroll speed.
      const v = ss - prevSs
      const target = -12 * Math.sin(Math.PI * t) + Math.max(-10, Math.min(10, v * 0.35)) * e + bank * (1 - e)
      rot += (target - rot) * 0.15
      setLean(rot)
      // The mission's path and readout belong to the hero: they fade with the scroll.
      const hero = lift * (1 - clamp01(raw / 90))
      path.style.opacity = String(0.85 * hero)
      wps.style.opacity = String(0.85 * hero)
      setTagX(x)
      setTagY(y + w * ASPECT * 0.5 + 8)
      setTagO(hero)
      // The trail grows once it is on the rail.
      setTrailH(Math.max(0, y - y0) * e)
      setTrailO(op * e)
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
      {/* The mission's route and waypoints, drawn over the hero. */}
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        <path ref={route} fill="none" stroke="var(--color-signal)" strokeWidth="1.3" strokeDasharray="6 6" opacity="0" />
        <path ref={marks} fill="none" stroke="var(--color-signal)" strokeWidth="1.3" opacity="0" />
      </svg>
      {/* Where it has been on the way down: a dashed red line from the first waypoint. */}
      <div
        ref={trail}
        className="absolute w-0 border-l border-dashed border-signal-lift opacity-0"
        style={{ left: RAIL_X, top: 0, height: 0 }}
      />
      <span
        ref={tag}
        className="readout absolute top-0 left-0 -translate-x-1/2 text-[0.62rem] whitespace-nowrap text-heather-800 opacity-0"
      >
        MISSION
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
