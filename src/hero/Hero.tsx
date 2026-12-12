import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { person } from '../content'
import { hasWebGL, isMobileLike, prefersReducedMotion } from '../lib/env'
import { scrollToId } from '../lib/scroll'
import MotionToggle from '../components/MotionToggle'
import FlightPath from './FlightPath'
import HeroCss from './HeroCss'
import { layers, leftEdgeGradient } from './layers'

const HeroScene = lazy(() => import('./HeroScene'))

type Mode = 'css' | 'loading' | 'webgl'
const LOAD_TIMEOUT_MS = 4500

function initialMode(): Mode {
  if (prefersReducedMotion() || isMobileLike() || !hasWebGL()) return 'css'
  return 'loading'
}

export default function Hero() {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [settled, setSettled] = useState(() => mode === 'css')
  const [onScreen, setOnScreen] = useState(true)
  const panel = useRef<HTMLDivElement>(null)
  const scanText = useRef<HTMLSpanElement>(null)

  // If the scene has not loaded in time, show the photo instead.
  useEffect(() => {
    if (mode !== 'loading') return
    const t = window.setTimeout(() => {
      setMode('css')
      setSettled(true)
    }, LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(t)
  }, [mode])

  // Stop rendering while the hero is off-screen.
  useEffect(() => {
    const el = panel.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const onReady = useCallback(() => setMode((m) => (m === 'loading' ? 'webgl' : m)), [])
  const onProgress = useCallback((p: number) => {
    if (scanText.current) scanText.current.textContent = String(Math.round(p * 100)).padStart(3, '0')
  }, [])
  const onSettled = useCallback(() => setSettled(true), [])
  const onLost = useCallback(() => {
    setMode('css')
    setSettled(true)
  }, [])

  const useGL = mode !== 'css'
  const lat = `${person.coords.lat.toFixed(2)}°N`
  const lon = `${person.coords.lon.toFixed(2)}°E`

  return (
    <section
      id="top"
      aria-label="Introduction"
      className="hero relative grid lg:grid-cols-[1fr_auto]"
      style={{ ['--edge' as string]: leftEdgeGradient, ['--sky0' as string]: layers.leftEdge[0].color }}
    >
      {/* The sky field: it continues the photo's left edge, colour for colour. */}
      <div className="hero-field relative flex flex-col px-6 pt-10 pb-8 sm:px-10 lg:pl-28 lg:pr-12 lg:pt-[9vh]">
        <p className="readout text-heather-800">
          Flight log · WP-00 · {lat} {lon} · {person.coords.label}
        </p>
        <h1 className="mt-6 text-[clamp(2.9rem,7.2vw,6.8rem)] leading-[0.92] font-[450] tracking-[-0.02em] text-ink">
          Mohammad
          <br />
          Al-Syouf
        </h1>
        <p className="mt-5 text-[clamp(1.25rem,2.1vw,1.9rem)] leading-tight italic text-ink">
          {person.title}
        </p>
        <p className="mt-6 max-w-[34ch] text-[clamp(1.05rem,1.35vw,1.3rem)] leading-snug text-ink">
          {person.tagline}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <a
            href="#about"
            onClick={(e) => {
              e.preventDefault()
              scrollToId('about')
            }}
            className="group readout inline-flex items-center gap-3 rounded-full bg-ink px-5 py-3 text-cloud-50 transition-colors hover:bg-signal"
          >
            Read the flight log
            <span aria-hidden="true" className="transition-transform group-hover:translate-y-0.5">
              ↓
            </span>
          </a>
          <a
            href={person.links.github}
            className="readout text-ink underline decoration-storm-400 underline-offset-4 hover:decoration-signal"
          >
            GitHub ↗
          </a>
        </div>
        <MotionToggle className="mt-8" />
        <p className="readout mt-auto hidden pt-10 text-ink lg:block">
          Scan <span ref={scanText}>{settled ? '100' : '000'}</span>% · 2.5D depth layers from one photo · not a 3D scan
        </p>
      </div>

      {/* The photograph. */}
      <div ref={panel} className="hero-panel relative overflow-hidden bg-[var(--sky0)]">
        <div className="hero-photo absolute inset-0">
          <HeroCss visible={mode !== 'webgl'} ghost={mode === 'loading'} />
          {useGL && (
            <Suspense fallback={null}>
              <HeroScene
                active={onScreen}
                onReady={onReady}
                onProgress={onProgress}
                onSettled={onSettled}
                onLost={onLost}
              />
            </Suspense>
          )}
          <FlightPath draw={settled} />
        </div>
        {mode === 'loading' && (
          <p className="readout absolute inset-x-0 top-1/2 text-center text-heather-800" role="status">
            Acquiring…
          </p>
        )}
        <span className="sr-only">
          Photo: Mohammad stands on an empty road under an overcast sky, smiling, with his quadcopter hovering
          to his left.
        </span>
      </div>
    </section>
  )
}
