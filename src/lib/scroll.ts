// The one scroll system: Lenis smooths the page, GSAP's ticker drives Lenis,
// and every Lenis scroll event updates ScrollTrigger. With reduced motion, Lenis
// is not created at all and ScrollTrigger reads native scroll.
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { prefersReducedMotion } from './env'

gsap.registerPlugin(ScrollTrigger)

let lenis: Lenis | null = null
let tick: ((time: number) => void) | null = null

export function startScroll(): () => void {
  if (prefersReducedMotion()) return () => {}

  lenis = new Lenis({ autoRaf: false, anchors: true })
  lenis.on('scroll', ScrollTrigger.update)
  tick = (time: number) => lenis?.raf(time * 1000)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)

  return () => {
    if (tick) gsap.ticker.remove(tick)
    lenis?.destroy()
    lenis = null
    tick = null
  }
}

/** Scroll to a section id: smoothly when Lenis is running, or at once (immediate). */
export function scrollToId(id: string, immediate = false): void {
  const el = document.getElementById(id)
  if (!el) return
  if (lenis) lenis.scrollTo(el, { immediate })
  else el.scrollIntoView({ behavior: immediate || prefersReducedMotion() ? 'auto' : 'smooth' })
  // Move focus for keyboard and screen-reader users.
  el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll: true })
}

export { gsap, ScrollTrigger }
