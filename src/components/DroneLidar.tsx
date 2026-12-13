// A lidar on the flying drone. Beams are aimed at what is around it, which is the person in the hero
// photo and the lines of text on the page. Each beam stops at the first surface it meets, leaves a
// return point there (shaded by the photo's depth on the person), and bounces off the surface: a
// short ray leaves at the mirrored angle. Nothing is drawn where a beam meets nothing. It is
// decoration, drawn from the page's text boxes and the person's cut-out and depth map. Off with
// reduced motion (the companion drone is too), and it stops when the drone is not on screen.
import { useEffect, useRef } from 'react'
import { gsap } from '../lib/scroll'
import { dronePos } from '../lib/droneAway'
import { asset } from '../lib/env'
import { photoFrame } from '../lib/photoFrame'
import { useCapabilities } from '../lib/hooks'

type Box = { l: number; t: number; r: number; b: number }

const TEXT = 'h1,h2,h3,h4,p,li,a,button,figcaption,.readout'
const LIFE = 1.1 // seconds a return stays
const BOUNCE_LIFE = 0.28
const CAP = 5000
const BCAP = 260
const MW = 120
const MH = 160

export default function DroneLidar() {
  const { motion } = useCapabilities()
  const cv = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = cv.current
    if (!motion || !canvas) return
    const ctx = canvas.getContext('2d')!
    let dpr = 1
    let vw = 0
    let vh = 0
    const size = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1)
      // The canvas's own CSS size, not innerWidth: with a classic scrollbar the window is wider than the
      // page's viewport, and a bitmap sized to the window would be squeezed sideways onto the canvas.
      vw = canvas.clientWidth || document.documentElement.clientWidth
      vh = canvas.clientHeight || window.innerHeight
      canvas.width = Math.round(vw * dpr)
      canvas.height = Math.round(vh * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dirty = true
    }

    // The person's cut-out and the photo's depth, as small grids in the photo's own frame.
    let mask: Uint8Array | null = null
    let depth: Float32Array | null = null
    let bodyCells: Uint32Array = new Uint32Array(0)
    const load = (src: string, fn: (d: Uint8ClampedArray) => void) => {
      const img = new Image()
      img.onload = () => {
        const c = document.createElement('canvas')
        c.width = MW
        c.height = MH
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.drawImage(img, 0, 0, MW, MH)
        fn(g.getImageData(0, 0, MW, MH).data)
      }
      img.src = asset(src)
    }
    load('hero/person-640.webp', (d) => {
      const m = new Uint8Array(MW * MH)
      const cells: number[] = []
      for (let i = 0; i < m.length; i++) {
        m[i] = d[i * 4 + 3] > 110 ? 1 : 0
        if (m[i]) cells.push(i)
      }
      mask = m
      bodyCells = Uint32Array.from(cells)
    })
    load('hero/depth.png', (d) => {
      const a = new Float32Array(MW * MH)
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255
      depth = a
    })

    // Lines of text, one box per line, refreshed when the page moves.
    let boxes: Box[] = []
    let dirty = true
    let lastCollect = -1
    const collect = () => {
      const out: Box[] = []
      const range = document.createRange()
      document.querySelectorAll<HTMLElement>(TEXT).forEach((el) => {
        if (out.length > 420 || el.closest('[aria-hidden="true"], .sr-only, nav')) return
        const r = el.getBoundingClientRect()
        if (r.bottom < 0 || r.top > vh || r.width < 4 || r.height < 4) return
        range.selectNodeContents(el)
        for (const q of Array.from(range.getClientRects())) {
          if (q.width < 6 || q.height < 6 || q.bottom < 0 || q.top > vh) continue
          out.push({ l: q.left - 2, t: q.top - 1, r: q.right + 2, b: q.bottom + 1 })
        }
      })
      boxes = out
    }
    const markDirty = () => {
      dirty = true
    }
    const onResize = () => size()
    size()
    window.addEventListener('scroll', markDirty, { passive: true })
    window.addEventListener('resize', onResize)
    // The page's scrollbar can appear after this mounts (the sections load later) without a window resize.
    const ro = new ResizeObserver(() => size())
    ro.observe(canvas)

    // Returns and bounces, as ring buffers.
    const px = new Float32Array(CAP)
    const py = new Float32Array(CAP)
    const pz = new Float32Array(CAP)
    const pt = new Float32Array(CAP)
    const pk = new Uint8Array(CAP) // 1 = on the person
    let head = 0
    let count = 0
    const bx0 = new Float32Array(BCAP)
    const by0 = new Float32Array(BCAP)
    const bx1 = new Float32Array(BCAP)
    const by1 = new Float32Array(BCAP)
    const bt = new Float32Array(BCAP)
    let bhead = 0
    let bcount = 0

    let clock = 0
    let wasOn = false
    const beams: number[] = []

    const tick = (_: number, dtMs: number) => {
      const dt = Math.min(dtMs / 1000, 0.1)
      const on = dronePos.op > 0.6 && !document.hidden
      if (!on) {
        if (wasOn) ctx.clearRect(0, 0, vw, vh)
        wasOn = false
        return
      }
      wasOn = true
      clock += dt
      if (dirty && clock - lastCollect > 0.2) {
        collect()
        dirty = false
        lastCollect = clock
      }
      ctx.clearRect(0, 0, vw, vh)

      const desk = dronePos.desk
      const R = desk ? 760 : 460
      const perFrame = desk ? 3 : 2
      const ox = dronePos.x
      const oy = dronePos.y + dronePos.w * 0.12
      const panel = photoFrame()
      const bodyOn = !!panel && !!mask && bodyCells.length > 0 && panel.bottom > 0 && panel.top < vh
      beams.length = 0

      for (let n = 0; n < perFrame; n++) {
        // Aim at a random spot on the person or on a line of text within reach.
        let tx = 0
        let ty = 0
        let ok = false
        for (let tries = 0; tries < 6 && !ok; tries++) {
          if (bodyOn && panel && (Math.random() < 0.55 || boxes.length === 0)) {
            const c = bodyCells[Math.floor(Math.random() * bodyCells.length)]
            tx = panel.left + ((c % MW) + 0.5) / MW * panel.width
            ty = panel.top + (Math.floor(c / MW) + 0.5) / MH * panel.height
          } else if (boxes.length) {
            const b = boxes[Math.floor(Math.random() * boxes.length)]
            tx = b.l + Math.random() * (b.r - b.l)
            ty = b.t + Math.random() * (b.b - b.t)
          } else break
          const d = Math.hypot(tx - ox, ty - oy)
          ok = d > 24 && d < R && tx > 0 && tx < vw && ty > 0 && ty < vh
        }
        if (!ok) continue
        const L = Math.hypot(tx - ox, ty - oy)
        const dx = (tx - ox) / L
        const dy = (ty - oy) / L

        // First surface on the way: a line of text (slab test) or the person (march the mask).
        let best = L + 4
        let nx = -dx
        let ny = -dy
        let onBody = false
        let bodyU = 0
        let bodyV = 0
        for (const b of boxes) {
          if (ox >= b.l && ox <= b.r && oy >= b.t && oy <= b.b) continue
          let t0 = 0
          let t1 = best
          let ax = 0
          if (dx !== 0) {
            const a = (b.l - ox) / dx
            const c = (b.r - ox) / dx
            const lo = Math.min(a, c)
            if (lo > t0) {
              t0 = lo
              ax = 1
            }
            t1 = Math.min(t1, Math.max(a, c))
          } else if (ox < b.l || ox > b.r) continue
          if (dy !== 0) {
            const a = (b.t - oy) / dy
            const c = (b.b - oy) / dy
            const lo = Math.min(a, c)
            if (lo > t0) {
              t0 = lo
              ax = 2
            }
            t1 = Math.min(t1, Math.max(a, c))
          } else if (oy < b.t || oy > b.b) continue
          if (t1 >= t0 && t0 > 0 && t0 < best) {
            best = t0
            onBody = false
            if (ax === 1) {
              nx = dx > 0 ? -1 : 1
              ny = 0
            } else {
              nx = 0
              ny = dy > 0 ? -1 : 1
            }
          }
        }
        if (bodyOn && panel && mask) {
          for (let s = 8; s < best; s += 4) {
            const x = ox + dx * s
            const y = oy + dy * s
            const u = (x - panel.left) / panel.width
            const v = (y - panel.top) / panel.height
            if (u < 0 || u >= 1 || v < 0 || v >= 1) continue
            const iu = Math.floor(u * MW)
            const iv = Math.floor(v * MH)
            if (mask[iv * MW + iu]) {
              best = s
              onBody = true
              bodyU = iu
              bodyV = iv
              // The surface faces away from the cut-out: minus the mask's gradient.
              let gx = 0
              let gy = 0
              for (let j = -3; j <= 3; j++) {
                for (let i = -3; i <= 3; i++) {
                  const a = iu + i
                  const b2 = iv + j
                  if (a < 0 || b2 < 0 || a >= MW || b2 >= MH) continue
                  if (mask[b2 * MW + a]) {
                    gx += i
                    gy += j
                  }
                }
              }
              const gl = Math.hypot(gx, gy)
              if (gl > 1.5) {
                nx = -gx / gl
                ny = -gy / gl
              } else {
                nx = -dx
                ny = -dy
              }
              break
            }
          }
        }
        if (best > L + 3) continue // it met nothing: no return, no beam
        const hx = ox + dx * best
        const hy = oy + dy * best
        if (dx * nx + dy * ny > 0) {
          nx = -nx
          ny = -ny
        }
        // Return point; on the person its height comes from the photo's depth.
        const z = onBody && depth ? depth[bodyV * MW + bodyU] : 0.35
        px[head] = hx
        py[head] = hy
        pz[head] = z
        pt[head] = clock
        pk[head] = onBody ? 1 : 0
        head = (head + 1) % CAP
        if (count < CAP) count++
        // The bounce: the ray mirrored about the surface, short.
        const dn = dx * nx + dy * ny
        const rx = dx - 2 * dn * nx
        const ry = dy - 2 * dn * ny
        // Only some returns bounce, and the bounce is short, so the surface is outlined, not scribbled over.
        if (Math.random() > 0.3) {
          beams.push(hx, hy)
          continue
        }
        const len = 14 + Math.random() * 12
        bx0[bhead] = hx
        by0[bhead] = hy
        bx1[bhead] = hx + rx * len
        by1[bhead] = hy + ry * len
        bt[bhead] = clock
        bhead = (bhead + 1) % BCAP
        if (bcount < BCAP) bcount++
        beams.push(hx, hy)
      }

      // The beams of this frame, from the drone to where they stopped.
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(208,72,90,0.2)'
      ctx.beginPath()
      for (let i = 0; i < beams.length; i += 2) {
        ctx.moveTo(ox, oy)
        ctx.lineTo(beams[i], beams[i + 1])
      }
      ctx.stroke()

      // The bounces, short and quick.
      ctx.lineWidth = 1
      for (let m = 0; m < bcount; m++) {
        const i = (bhead - 1 - m + BCAP) % BCAP
        const age = clock - bt[i]
        if (age > BOUNCE_LIFE) break
        const a = 1 - age / BOUNCE_LIFE
        ctx.strokeStyle = `rgba(222,110,126,${0.7 * a})`
        ctx.beginPath()
        ctx.moveTo(bx0[i], by0[i])
        ctx.lineTo(bx1[i], by1[i])
        ctx.stroke()
      }

      // The returns: on the person they are larger and darker where the photo is nearer.
      for (let m = 0; m < count; m++) {
        const i = (head - 1 - m + CAP) % CAP
        const age = clock - pt[i]
        if (age > LIFE) break
        const a = 1 - age / LIFE
        const z = pz[i]
        const body = pk[i] === 1
        const s = body ? 2 + z * 1.8 : 2.2
        const r = body ? Math.round(160 - z * 20) : 208
        const g = body ? Math.round(44 - z * 10) : 72
        const b = body ? Math.round(66 - z * 10) : 90
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.3 + 0.7 * a) * (body ? 0.95 : 0.85)})`
        ctx.fillRect(px[i] - s / 2, py[i] - s / 2, s, s)
      }
    }
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      window.removeEventListener('scroll', markDirty)
      window.removeEventListener('resize', onResize)
      ro.disconnect()
    }
  }, [motion])

  if (!motion) return null
  return <canvas ref={cv} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[38] h-full w-full" />
}
