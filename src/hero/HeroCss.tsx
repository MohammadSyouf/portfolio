// The CSS hero: the same layers as plain images. Used on mobile, without WebGL,
// with reduced motion, and as the fallback if the WebGL scene fails.
import { useEffect, useRef } from 'react'
import { prefersReducedMotion } from '../lib/env'
import { heroUrls, layers } from './layers'

type Props = { visible: boolean }

export default function HeroCss({ visible }: Props) {
  const root = useRef<HTMLDivElement>(null)

  // Subtle parallax: pointer on desktop, scroll on touch. Off with reduced motion.
  useEffect(() => {
    const el = root.current
    if (!el || !visible || prefersReducedMotion()) return
    const fine = window.matchMedia('(pointer: fine)').matches
    let tx = 0
    let ty = 0
    let x = 0
    let y = 0
    let raf = 0
    const apply = () => {
      x += (tx - x) * 0.08
      y += (ty - y) * 0.08
      el.style.setProperty('--px', x.toFixed(4))
      el.style.setProperty('--py', y.toFixed(4))
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.0005 ? requestAnimationFrame(apply) : 0
    }
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(apply)
    }
    const onMove = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth) * 2 - 1
      ty = (e.clientY / window.innerHeight) * 2 - 1
      kick()
    }
    const onScroll = () => {
      ty = Math.min(1, window.scrollY / window.innerHeight) * 2
      kick()
    }
    if (fine) window.addEventListener('pointermove', onMove, { passive: true })
    else window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('scroll', onScroll)
    }
  }, [visible])

  // Shift per layer, in % of the frame: far layers move against the pointer.
  const layer = (depth: number) => ({
    transform: `translate3d(calc(var(--px, 0) * ${((depth - 0.45) * 1.1).toFixed(3)}%), calc(var(--py, 0) * ${((depth - 0.45) * 1.1).toFixed(3)}%), 0) scale(1.025)`,
  })

  const img = 'absolute inset-0 h-full w-full object-cover select-none'
  return (
    <div
      ref={root}
      className="absolute inset-0 overflow-hidden transition-opacity duration-700"
      style={{ opacity: visible ? 1 : 0 }}
      aria-hidden="true"
    >
      {/* The untouched photo first: it paints at once (it is preloaded) and the
          layers above it then take over with parallax. */}
      <img src={heroUrls.photo} alt="" className={img} fetchPriority="high" />
      <img src={heroUrls.plate} alt="" className={img} style={layer(0.2)} decoding="async" />
      <div className={`${img} motion-safe:animate-[hover-bob_3.6s_ease-in-out_infinite]`}>
        <img src={heroUrls.drone} alt="" className={img} style={layer(Math.max(layers.drone.depth, 0.32))} decoding="async" />
      </div>
      <img src={heroUrls.person} alt="" className={img} style={layer(layers.person.depth)} decoding="async" />
    </div>
  )
}
