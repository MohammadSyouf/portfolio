// Capability checks that decide between the WebGL hero and the CSS fallback.

/** The system setting (Windows: Show animations; macOS: Reduce motion). */
export function systemReducesMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const KEY = 'motion'

/** The visitor's own choice on this site, if they made one. */
export function motionChoice(): 'on' | 'off' | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'on' || v === 'off' ? v : null
  } catch {
    return null
  }
}

export function setMotionChoice(v: 'on' | 'off' | null): void {
  try {
    if (v) localStorage.setItem(KEY, v)
    else localStorage.removeItem(KEY)
  } catch {
    // Storage blocked: the choice just does not stick.
  }
}

/** Reduced motion applies unless the visitor turned animations on here. */
export function prefersReducedMotion(): boolean {
  const c = motionChoice()
  return c ? c === 'off' : systemReducesMotion()
}

/** Touch-first or narrow screens get the lighter CSS hero. */
export function isMobileLike(): boolean {
  return window.matchMedia('(pointer: coarse), (max-width: 767px)').matches
}

let webglCache: boolean | null = null
export function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache
  try {
    const canvas = document.createElement('canvas')
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    webglCache = !!gl
    // Release the probe context right away.
    ;(gl as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webglCache = false
  }
  return webglCache
}

/** Resolve a path in /public against the Vite base ('/portfolio/'). */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}
