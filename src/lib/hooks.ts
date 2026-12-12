import { useEffect, useState, type RefObject } from 'react'
import { hasWebGL, isMobileLike, prefersReducedMotion } from './env'

/** True once (or while, with `once: false`) the element is near the viewport. */
export function useInView(ref: RefObject<Element | null>, rootMargin = '0px', once = false): boolean {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        setInView(e.isIntersecting)
        if (e.isIntersecting && once) io.disconnect()
      },
      { rootMargin },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [ref, rootMargin, once])
  return inView
}

export type Capabilities = { motion: boolean; webgl3d: boolean; mobile: boolean }

/** Read once on mount: what this visitor's device gets. */
export function useCapabilities(): Capabilities {
  const [caps] = useState<Capabilities>(() => {
    const motion = !prefersReducedMotion()
    const mobile = isMobileLike()
    return { motion, mobile, webgl3d: hasWebGL() && !mobile }
  })
  return caps
}
