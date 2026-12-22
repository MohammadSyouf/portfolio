// The drone in the photo, alive. Once the hero has resolved it lifts off the
// photo with its rotors spinning and cruises a smooth loop over a wide area of
// the hero: the sky, the road, and the open field beside the text. While the camera
// travels into the photo it leads, from stop to stop; then it leaves the hero, flies left across the hero while shrinking and
// joins the waypoint rail; from there its height is how far down the page you
// are, with a dashed trail behind it, and it lands at the last waypoint. It keeps
// away from the mouse cursor: it eases out of the cursor's way, leans into the
// escape and glides back to its path when the cursor leaves.
// On phones and tablets (no rail) the loop runs over the photo's sky and the open road,
// clear of the person, and after the first scroll the drone docks, small, on the right
// edge with the same dashed trail. Off with reduced motion, where the photo stays as is.
import { useEffect, useRef } from 'react'
import mini from '../generated/drone-mini.json'
import { asset } from '../lib/env'
import { heroDive, setDroneAway, setDronePos } from '../lib/droneAway'
import { photoFrame } from '../lib/photoFrame'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'

const END_W = 68 // width on the rail, px
const RAIL_X = 29 // centre of the rail line, px from the left edge
const DRONE_X = 33 // centre of the drone beside it
const PHONE_W = 34 // width when docked on a phone, px
const PHONE_EDGE = 20 // centre of the docked drone, px from the right edge
const LAUNCH_MS = 3800 // the scan has resolved by then
const CRUISE = 125 // px per second along the loop
const ASPECT = mini.height / mini.width

// The three rotors visible in the photo, in sprite pixels (480 wide): hub,
// blade half-length, the blade's tilt in the photo, and its spin period. The
// photo's own blurred blades are removed from the sprite (tools/make_responsive.py).
const ROTORS = [
  { cx: 129, cy: 106, r: 100, tilt: -3.4, period: 0.085, phase: 0 },
  { cx: 75, cy: 149, r: 64, tilt: -4, period: 0.092, phase: -0.03 },
  { cx: 388, cy: 131, r: 90, tilt: 2, period: 0.08, phase: -0.055 },
]

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** A closed Catmull-Rom curve through the points, sampled evenly by length. */
function sampleLoop(p: [number, number][], per = 90) {
  const n = p.length
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]]
    for (let k = 0; k < per; k++) {
      const t = k / per
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
      xs.push(f(p0[0], p1[0], p2[0], p3[0]))
      ys.push(f(p0[1], p1[1], p2[1], p3[1]))
    }
  }
  const cum = [0]
  for (let i = 1; i <= xs.length; i++) {
    const j = i % xs.length
    cum.push(cum[i - 1] + Math.hypot(xs[j] - xs[i - 1], ys[j] - ys[i - 1]))
  }
  return { xs, ys, cum, length: cum[cum.length - 1] }
}

export default function DroneCompanion({ sections }: { sections: boolean }) {
  const { motion } = useCapabilities()
  const drone = useRef<HTMLDivElement>(null)
  const lean = useRef<HTMLDivElement>(null)
  const trail = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!motion || !drone.current || !lean.current || !trail.current) return
    const mq = window.matchMedia('(min-width: 1024px)')
    let railX = RAIL_X
    let droneX = DRONE_X
    let endW = END_W
    // Home (on the photo's drone, viewport px at scroll 0), its size, the loop, the rail ends.
    let sx = 0
    let sy = 0
    let sw = 200
    // The photo panel in page coordinates (phones): the person stands in its lower right, and the
    // drone is kept off him wherever the page is scrolled to.
    const panelBox = { l: 0, t: 0, w: 0, h: 0 }
    let y0 = 0
    let y1 = 0
    let loop = sampleLoop([
      [0, 0],
      [1, 0],
      [1, 1],
    ])
    const measure = () => {
      const desk = mq.matches
      railX = desk ? RAIL_X : window.innerWidth - PHONE_EDGE
      droneX = desk ? DRONE_X : railX
      endW = desk ? END_W : PHONE_W
      if (trail.current) trail.current.style.left = `${railX}px`
      const panel = document.querySelector<HTMLElement>('.hero-panel')
      if (panel) {
        const r = panel.getBoundingClientRect()
        const [bx0, by0, bx1, by1] = mini.bbox
        // From the hero's own top, which is the page's: the hero is pinned while the camera
        // travels into the photo, so the scroll position does not say where it is.
        const heroTop = panel.closest('section')?.getBoundingClientRect().top ?? -window.scrollY
        const L = r.left + window.scrollX
        const T = r.top - heroTop
        panelBox.l = L
        panelBox.t = T
        panelBox.w = r.width
        panelBox.h = r.height
        sx = L + ((bx0 + bx1) / 2) * r.width
        sy = T + ((by0 + by1) / 2) * r.height
        sw = (bx1 - bx0) * r.width
        if (!desk) {
          // Phones: the text is above the photo. Fly over the sky (above his head, which is the
          // lower right of the photo) and the open road on the left.
          const P = (fx: number, fy: number): [number, number] => [L + fx * r.width, T + fy * r.height]
          loop = sampleLoop([
            [sx, sy],
            P(0.4, 0.12),
            P(0.72, 0.1),
            P(0.92, 0.2),
            P(0.62, 0.26),
            P(0.3, 0.1),
            P(0.1, 0.28),
            P(0.14, 0.52),
            P(0.36, 0.7),
            P(0.46, 0.5),
          ])
        } else {
        // Keep clear of the headline and the buttons: the loop's left side runs
        // in the gap beside the text, and its low side over the road, clear of the map's markers.
        const h1 = document.querySelector<HTMLElement>('.hero-field h1')?.getBoundingClientRect()
        const cta = document.querySelector<HTMLElement>('.hero-field a[href="#about"]')?.getBoundingClientRect()
        const half = sw * 0.45
        // The words, not the (wider) box of the heading.
        let textRight = h1 ? h1.right : L - 0.3 * r.width
        const h1el = document.querySelector('.hero-field h1')
        if (h1el) {
          const range = document.createRange()
          range.selectNodeContents(h1el)
          textRight = range.getBoundingClientRect().right
        }
        const textR = textRight + 30
        const textB = (cta ? cta.bottom - heroTop : T + 0.6 * r.height) + 40
        const lowY = Math.min(T + r.height - half * 0.9, Math.max(textB + half * 0.6, T + 0.68 * r.height))
        const gapX = Math.max(textR + half, L - 0.12 * r.width)
        loop = sampleLoop([
          [sx, sy], // home, in the photo
          [L + 0.8 * r.width, T + 0.14 * r.height], // over his head, high
          [L + 0.5 * r.width, T + 0.085 * r.height + half * 0.4],
          [L + 0.12 * r.width, T + 0.2 * r.height],
          [gapX, T + 0.42 * r.height], // the gap beside the text
          [L + 0.02 * r.width, T + 0.62 * r.height], // where the map meets the road
          [L + 0.14 * r.width, lowY - 10], // the road
          [L + 0.3 * r.width, T + 0.55 * r.height],
        ])
        }
      }
      if (!desk) {
        y0 = 72
        y1 = window.innerHeight - 64
        if (trail.current) trail.current.style.top = `${y0}px`
        return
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

    const t0 = performance.now()
    let launched = -1 // seconds timestamp of lift-off
    let ss = window.scrollY // smoothed scroll
    let rot = 0
    let width = sw
    let mx = sx
    let my = sy
    let vx = 0
    let gLead = 0 // how much it is leading the camera, and where to
    let gx0 = sx
    let gy0 = sy
    let lastTick = performance.now()
    // The cursor (viewport px; far away until the mouse moves) and the drone's escape offset.
    let pcx = -9999
    let pcy = -9999
    let ox = 0
    let oy = 0
    let kx = 0 // the push that keeps the drone off the person (phones), eased
    let ky = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      pcx = e.clientX
      pcy = e.clientY
    }
    const onLeave = () => {
      pcx = -9999
      pcy = -9999
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('mouseleave', onLeave)

    const tick = () => {
      if (width !== sw) {
        width = sw
        gsap.set(el, { width: sw })
      }
      const vh = window.innerHeight
      const raw = window.scrollY
      const now = performance.now()
      // Lift-off: after the scan has resolved, or at the first scroll.
      if (launched < 0 && (now - t0 > LAUNCH_MS || raw > 4)) launched = now / 1000
      const fly = launched < 0 ? 0 : now / 1000 - launched
      const lift = clamp01(fly / 1.2)

      const prevSs = ss
      ss += (raw - ss) * 0.2
      if (Math.abs(raw - ss) < 0.05) ss = raw
      const max = Math.max(1, document.documentElement.scrollHeight - vh)
      const railY = lerp(y0, y1, clamp01(ss / max))

      // The loop: speeds up from the hover, then cruises at a steady speed.
      const dist = fly < 2 ? (CRUISE * fly * fly) / 4 : CRUISE * (fly - 1)
      const s = dist % loop.length
      let lo = 0
      let hi = loop.cum.length - 1
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (loop.cum[mid] <= s) lo = mid
        else hi = mid
      }
      const nx = loop.xs[lo % loop.xs.length]
      const ny = loop.ys[lo % loop.ys.length]
      vx += ((nx - mx) - vx) * 0.1
      mx = nx
      my = ny

      // The first screen of scrolling: leave the loop, fly to the rail.
      // While the hero is pinned the drone leads the camera instead, and leaves near the end.
      const t = clamp01((ss - Math.max(0, heroDive.len - vh * 0.35)) / (vh * 0.9))
      const lead = mq.matches ? heroDive.g : 0
      // By the clock, not by the frame, so a slow device is not left behind.
      const dt = Math.min(0.25, (now - lastTick) / 1000)
      lastTick = now
      gLead += (lead - gLead) * (1 - Math.exp(-5 * dt))
      const follow = 1 - Math.exp(-4.4 * dt)
      gx0 += (heroDive.gx - gx0) * follow
      gy0 += (heroDive.gy - gy0) * follow
      const e = ease(t)
      // On phones the loop is drawn on the photo, so it scrolls with it.
      const myS = lerp(mq.matches ? my : my - raw, gy0, gLead)
      const x = lerp(lerp(mx, gx0, gLead), droneX, e)
      const y = lerp(myS, railY, e) - 80 * Math.sin(Math.PI * t) // a lift on the way
      // A touch larger when low in the frame (nearer the camera).
      const wLoop = sw * lerp(0.8 + 0.3 * clamp01(myS / vh), Math.min(0.72, (vh * 0.145) / sw), gLead) // small enough to fit between the skyline and a label
      const w = lerp(wLoop, endW, e)

      // Keep away from the cursor: inside a ring around it the drone is pushed to the ring's edge
      // (smoothly), never off the screen, and the push fades out as the cursor goes.
      const op = Math.max(lift, clamp01(raw / 30))
      const dx = x - pcx
      const dy = y - pcy
      const dist2 = Math.hypot(dx, dy)
      const ring = w * 0.75 + 90
      const push = dist2 < ring && op > 0.5 ? ring - dist2 : 0
      // On the rail, against the left edge, it dodges up or down rather than sideways.
      const ddx = dx * (1 - 0.85 * e)
      let ddy = dy
      if (e > 0.5 && Math.abs(ddy) < 14) ddy = ddy < 0 || (ddy === 0 && y > vh / 2) ? -14 : 14
      const dd = Math.hypot(ddx, ddy) || 1
      const pox = ox
      ox += ((ddx / dd) * push - ox) * 0.13
      oy += ((ddy / dd) * push - oy) * 0.13
      const vw = window.innerWidth
      const halfW = w / 2 + 6
      const halfH = (w * ASPECT) / 2 + 6
      const fx = ox < 0 ? Math.max(x + ox, Math.min(x, halfW)) : Math.min(x + ox, Math.max(x, vw - halfW))
      const fy = oy < 0 ? Math.max(y + oy, Math.min(y, halfH)) : Math.min(y + oy, Math.max(y, vh - halfH))
      const escape = ox - pox

      // Phones: never over the person. His box is the photo's lower right (face included); if the
      // drone would overlap it, it eases out to the left (over the road) or up (over the sky).
      let tkx = 0
      let tky = 0
      const pf = mq.matches ? null : photoFrame()
      if (pf) {
        const rl = pf.left + pf.width * 0.5
        const rt = pf.top + pf.height * 0.2
        const rb = pf.bottom + pf.height * 0.02
        const hw = w / 2 + 16
        const hh = (w * ASPECT) / 2 + 16
        const overX = fx + hw - rl // > 0: right side of the drone is past the box's left edge
        const overY = fy + hh - rt // > 0: bottom of the drone is below the box's top edge
        if (overX > 0 && overY > 0 && fy - hh < rb) {
          if (overX < overY) tkx = -overX
          else tky = -overY
        }
      }
      kx += (tkx - kx) * 0.3
      ky += (tky - ky) * 0.3
      const gx = fx + kx
      // Leading the camera, it keeps under the skyline, whatever pushes it: the aircraft over
      // the second stop has the sky. The limit comes in with the lead, and goes with it.
      const floor = heroDive.skyline + (w * ASPECT) / 2 + 12 - (1 - gLead * (1 - e)) * vh
      const gy = Math.max(fy + ky, floor)

      setX(gx)
      setY(gy)
      setSX(w / sw)
      setSY(w / sw)
      // It takes over from the photo's drone as it lifts off.
      setOp(op)
      setDronePos(gx, gy, w, op, e, mq.matches)
      setDroneAway(clamp01((op - 0.3) / 0.4))
      // Banks into its turns on the loop; leans into the flight on the way to the rail.
      const v = ss - prevSs
      const target =
        -12 * Math.sin(Math.PI * t) +
        Math.max(-10, Math.min(10, v * 0.35)) * e +
        Math.max(-9, Math.min(9, vx * 4)) * (1 - e) +
        Math.max(-16, Math.min(16, escape * 1.6)) // leans into the escape
      rot += (target - rot) * 0.12
      setLean(rot)
      // The trail grows once it is on the rail.
      setTrailH(Math.max(0, y - y0) * e)
      setTrailO(op * e)
    }
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      window.removeEventListener('resize', measure)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      setDroneAway(0)
    }
  }, [motion, sections])

  if (!motion) return null
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[39]">
      {/* Where it has been on the way down: a dashed red line from the first waypoint. */}
      <div
        ref={trail}
        className="absolute w-0 border-l border-dashed border-signal-lift opacity-0"
        style={{ left: RAIL_X, top: 0, height: 0 }}
      />
      <div ref={drone} className="absolute top-0 left-0 opacity-0" style={{ aspectRatio: `1 / ${ASPECT}` }}>
        <div style={{ animation: 'rn-bob 3.2s ease-in-out infinite' }}>
          <div ref={lean} className="relative">
            <img
              src={asset('hero/drone-mini.webp')}
              width={mini.width}
              height={mini.height}
              alt=""
              className="block w-full"
              onError={(e) => (e.currentTarget.style.display = 'none')}
            />
            {/* Spinning rotors: a blade pair seen nearly edge-on, turning too fast to follow. */}
            {ROTORS.map((o) => (
              <div
                key={o.cx}
                className="absolute"
                style={{
                  left: `${((o.cx - o.r) / mini.width) * 100}%`,
                  top: `${((o.cy - 9) / mini.height) * 100}%`,
                  width: `${((2 * o.r) / mini.width) * 100}%`,
                  height: `${(18 / mini.height) * 100}%`,
                  transform: `rotate(${o.tilt}deg)`,
                }}
              >
                {/* A faint disc for the blur the eye sees... */}
                <div
                  className="absolute inset-0"
                  style={{ background: 'radial-gradient(ellipse at center, rgba(176,34,56,0.22) 0%, rgba(176,34,56,0.1) 55%, transparent 72%)' }}
                />
                {/* ...and the blades themselves. */}
                <svg
                  viewBox="0 0 200 18"
                  preserveAspectRatio="none"
                  className="absolute inset-0 h-full w-full"
                  style={{ animation: `rn-prop ${o.period}s linear ${o.phase}s infinite` }}
                >
                  <path d="M0 9 Q45 3 100 7 Q155 3 200 9 Q155 15 100 11 Q45 15 0 9 Z" fill="#a8142c" />
                </svg>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
