// A 3D lidar on the flying drone. It spins a cone of beams (rings of different tilt, like a
// multi-channel scanning lidar) from the drone down onto the page. The page is treated as a relief:
// a line of text stands a little proud of the page, the photo is lifted by its own depth map
// (road, trees, and the person nearest to the viewer). Each beam stops where it meets that relief, so the rings
// bend and break over the text and over the person, and each return is drawn with its height:
// larger, darker and brighter the nearer it is to the drone. It is decoration, drawn from the page's
// text boxes and the photo's depth map. Off with reduced motion (the companion drone is too), and it
// stops when the drone is not on screen.
import { useEffect, useRef } from 'react'
import { gsap } from '../lib/scroll'
import { dronePos } from '../lib/droneAway'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'


const TEXT = 'h1,h2,h3,h4,p,li,a,button,figcaption,.readout'
const CELL = 8 // px per relief cell
const LIFE = 1.5 // seconds a return stays
const TEXT_H = 46 // how far a line of text stands off the page, in px
const PHOTO_H = 190 // relief of the photo's nearest depth, in px
const BODY_H = 150 // the person is at least this high

// Point storage: x, y, z (height), birth time.
const CAP = 6000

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
    let gw = 0
    let gh = 0
    let relief = new Float32Array(0)
    const size = () => {
      dpr = Math.min(1.5, window.devicePixelRatio || 1)
      vw = window.innerWidth
      vh = window.innerHeight
      canvas.width = Math.round(vw * dpr)
      canvas.height = Math.round(vh * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      gw = Math.ceil(vw / CELL)
      gh = Math.ceil(vh / CELL)
      relief = new Float32Array(gw * gh)
      dirty = true
    }

    // The photo's depth (near = bright) and the person's cut-out, as small grids.
    const DW = 120
    const DH = 160
    let depth: Float32Array | null = null
    let person: Uint8Array | null = null
    const load = (src: string, fn: (d: Uint8ClampedArray) => void) => {
      const img = new Image()
      img.onload = () => {
        const c = document.createElement('canvas')
        c.width = DW
        c.height = DH
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.drawImage(img, 0, 0, DW, DH)
        fn(g.getImageData(0, 0, DW, DH).data)
        dirty = true
      }
      img.src = asset(src)
    }
    load('hero/depth.png', (d) => {
      const a = new Float32Array(DW * DH)
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255
      depth = a
    })
    load('hero/person-640.webp', (d) => {
      const a = new Uint8Array(DW * DH)
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 110 ? 1 : 0
      person = a
    })

    // The relief of what is on screen: text lines and the photo, rebuilt when the page moves.
    let dirty = true
    let lastBuild = -1
    const build = () => {
      relief.fill(0)
      const panel = document.querySelector<HTMLElement>('.hero-panel')?.getBoundingClientRect()
      if (panel && depth && panel.bottom > 0 && panel.top < vh) {
        const i0 = Math.max(0, Math.floor(panel.left / CELL))
        const i1 = Math.min(gw - 1, Math.ceil(panel.right / CELL))
        const j0 = Math.max(0, Math.floor(panel.top / CELL))
        const j1 = Math.min(gh - 1, Math.ceil(panel.bottom / CELL))
        for (let j = j0; j <= j1; j++) {
          const v = ((j + 0.5) * CELL - panel.top) / panel.height
          if (v < 0 || v >= 1) continue
          for (let i = i0; i <= i1; i++) {
            const u = ((i + 0.5) * CELL - panel.left) / panel.width
            if (u < 0 || u >= 1) continue
            const k = Math.floor(v * DH) * DW + Math.floor(u * DW)
            // The sky is far (flat); the road and trees rise toward the viewer.
            const dv = depth[k]
            let h = dv < 0.14 ? 0 : Math.pow(dv, 1.25) * PHOTO_H
            if (person && person[k]) h = Math.max(h, BODY_H + depth[k] * 50)
            relief[j * gw + i] = h
          }
        }
      }
      const range = document.createRange()
      let n = 0
      document.querySelectorAll<HTMLElement>(TEXT).forEach((el) => {
        if (n > 420 || el.closest('[aria-hidden="true"], .sr-only, nav')) return
        const r = el.getBoundingClientRect()
        if (r.bottom < 0 || r.top > vh || r.width < 4 || r.height < 4) return
        range.selectNodeContents(el)
        for (const q of Array.from(range.getClientRects())) {
          if (q.width < 6 || q.height < 6 || q.bottom < 0 || q.top > vh) continue
          n++
          const i0 = Math.max(0, Math.floor((q.left - 2) / CELL))
          const i1 = Math.min(gw - 1, Math.floor((q.right + 2) / CELL))
          const j0 = Math.max(0, Math.floor((q.top - 1) / CELL))
          const j1 = Math.min(gh - 1, Math.floor((q.bottom + 1) / CELL))
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) relief[j * gw + i] = Math.max(relief[j * gw + i], TEXT_H)
        }
      })
    }
    const at = (x: number, y: number) => {
      const i = Math.floor(x / CELL)
      const j = Math.floor(y / CELL)
      return i < 0 || j < 0 || i >= gw || j >= gh ? 0 : relief[j * gw + i]
    }
    const markDirty = () => {
      dirty = true
    }
    const onResize = () => size()
    size()
    window.addEventListener('scroll', markDirty, { passive: true })
    window.addEventListener('resize', onResize)

    // Returns, as a ring buffer.
    const px = new Float32Array(CAP)
    const py = new Float32Array(CAP)
    const pz = new Float32Array(CAP)
    const pt = new Float32Array(CAP)
    let head = 0
    let count = 0
    const push = (x: number, y: number, z: number, t: number) => {
      px[head] = x
      py[head] = y
      pz[head] = z
      pt[head] = t
      head = (head + 1) % CAP
      if (count < CAP) count++
    }

    let clock = 0
    let spin = 0
    let wasOn = false
    const lastHit: { x: number; y: number }[] = []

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
      if (dirty && clock - lastBuild > 0.07) {
        build()
        dirty = false
        lastBuild = clock
      }
      ctx.clearRect(0, 0, vw, vh)

      const desk = dronePos.desk
      const K = desk ? 8 : 6 // rings (channels)
      const zO = desk ? 360 : 240 // height of the lidar above the page, px
      const phi0 = 0.16
      const phi1 = desk ? 1.12 : 1.0
      const STEP = desk ? 0.028 : 0.05 // angle between returns on a ring, radians
      const ox = dronePos.x
      const oy = dronePos.y + dronePos.w * 0.12

      // Spin: new returns for the angle just swept, on every ring.
      const dSpin = dt * 3.2
      const a0 = spin
      spin += dSpin
      const first = Math.ceil(a0 / STEP)
      const last = Math.floor(spin / STEP)
      for (let k = 0; k < K; k++) {
        const phi = phi0 + ((phi1 - phi0) * k) / (K - 1)
        const sp = Math.sin(phi)
        const cp = Math.cos(phi)
        // The rings counter-rotate a little so they do not line up.
        for (let n = first; n <= last; n++) {
          const al = n * STEP * (k % 2 ? 1 : -1) + k * 0.6
          const dx = sp * Math.cos(al)
          const dy = sp * Math.sin(al)
          // Where the beam meets the relief: start on the page and lift to the surface it hits.
          let h = 0
          let x = 0
          let y = 0
          for (let it = 0; it < 6; it++) {
            const tt = (zO - h) / cp
            x = ox + dx * tt
            y = oy + dy * tt
            const nh = at(x, y)
            if (Math.abs(nh - h) < 2) {
              h = nh
              break
            }
            h = Math.min(nh, zO - 20)
          }
          if (x < -10 || y < -10 || x > vw + 10 || y > vh + 10) continue
          push(x, y, h, clock)
          lastHit[k] = { x, y }
        }
      }

      // The beams of the newest returns, one per ring.
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(208,72,90,0.26)'
      ctx.beginPath()
      for (let k = 0; k < K; k++) {
        const h = lastHit[k]
        if (!h) continue
        ctx.moveTo(ox, oy)
        ctx.lineTo(h.x, h.y)
      }
      ctx.stroke()

      // The returns: height makes them larger and darker, age fades them.
      for (let m = 0; m < count; m++) {
        const idx = (head - 1 - m + CAP) % CAP
        const age = clock - pt[idx]
        if (age > LIFE) break
        const a = 1 - age / LIFE
        const z = pz[idx]
        const hz = Math.min(1, z / 200)
        const s = 1.9 + hz * 2.2 + a * 0.9
        // near: deep red; on the page: light red
        const r = Math.round(208 - hz * 65)
        const g = Math.round(72 - hz * 38)
        const b = Math.round(90 - hz * 32)
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.4 + 0.6 * a) * (0.6 + 0.4 * hz)})`
        ctx.fillRect(px[idx] - s / 2, py[idx] - s / 2, s, s)
      }
    }
    gsap.ticker.add(tick)
    return () => {
      gsap.ticker.remove(tick)
      window.removeEventListener('scroll', markDirty)
      window.removeEventListener('resize', onResize)
    }
  }, [motion])

  if (!motion) return null
  return <canvas ref={cv} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[38] h-full w-full" />
}
