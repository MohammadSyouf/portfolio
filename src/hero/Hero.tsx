// The first screen. With WebGL on desktop the whole of it is one 3D world
// (HeroScene.tsx), pinned while the scroll flies the camera into the photo; elsewhere it
// is the photo beside the text.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { heroFacts, person } from '../content'
import { asset, hasWebGL, isMobileLike, prefersReducedMotion } from '../lib/env'
import { heroDive } from '../lib/droneAway'
import { gsap, scrollToId, ScrollTrigger } from '../lib/scroll'
import MotionToggle from '../components/MotionToggle'
import FlightPath from './FlightPath'
import HeroCss from './HeroCss'
import { layers, leftEdgeGradient } from './layers'

const HeroScene = lazy(() => import('./HeroScene'))

type Mode = 'css' | 'loading' | 'webgl'
const LOAD_TIMEOUT_MS = 4500
const DIVE_SCREENS = 2.8 // how much scrolling the way in takes, in screens

function initialMode(): Mode {
  if (prefersReducedMotion() || isMobileLike() || !hasWebGL()) return 'css'
  return 'loading'
}

export default function Hero() {
  const [mode, setMode] = useState<Mode>(initialMode)
  const [settled, setSettled] = useState(() => mode === 'css')
  const [onScreen, setOnScreen] = useState(true)
  const root = useRef<HTMLElement>(null)
  const copy = useRef<HTMLDivElement>(null)
  const haze = useRef<HTMLDivElement>(null)
  const labels = useRef<(HTMLElement | null)[]>([])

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
    const el = root.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const onReady = useCallback(() => setMode((m) => (m === 'loading' ? 'webgl' : m)), [])
  const onSettled = useCallback(() => setSettled(true), [])
  const onLost = useCallback(() => {
    setMode('css')
    setSettled(true)
  }, [])

  const useGL = mode !== 'css'

  // The way in: the hero stays put while the camera goes down the road, the text clears,
  // and haze rises from below, in the colour the next section starts with.
  useLayoutEffect(() => {
    if (!useGL || !root.current) return
    const ctx = gsap.context(() => {
      gsap.timeline({
        scrollTrigger: {
          trigger: root.current,
          start: 'top top',
          end: () => `+=${(heroDive.len = window.innerHeight * DIVE_SCREENS)}`,
          pin: true,
          scrub: 0.5,
          invalidateOnRefresh: true,
        },
      })
        .to(heroDive, { v: 1, duration: 1, ease: 'none' }, 0)
        .to(copy.current, { autoAlpha: 0, y: -60, scale: 1.06, transformOrigin: '0% 60%', duration: 0.15, ease: 'power1.in' }, 0.02)
        .fromTo(haze.current, { opacity: 0 }, { opacity: 1, duration: 0.16, ease: 'power1.inOut' }, 0.84)
    }, root)
    return () => {
      ctx.revert()
      heroDive.v = heroDive.len = heroDive.g = 0
      // If the 3D gives way to the photo, the pinned distance goes with it: everything below
      // moves up and has to be measured again.
      requestAnimationFrame(() => ScrollTrigger.refresh())
    }
  }, [useGL])
  const lat = `${person.coords.lat.toFixed(2)}°N`
  const lon = `${person.coords.lon.toFixed(2)}°E`

  return (
    <section
      ref={root}
      id="top"
      aria-label="Introduction"
      className="hero relative grid lg:grid-cols-[1fr_auto]"
      style={{ ['--edge' as string]: leftEdgeGradient, ['--sky0' as string]: layers.leftEdge[0].color }}
    >
      {/* A still of the map: shown faintly while the 3D loads, and in its place without it. */}
      <div
        className="hero-map absolute inset-0 transition-opacity duration-700"
        style={{ opacity: mode === 'css' ? 1 : mode === 'loading' ? 0.45 : 0 }}
        aria-hidden="true"
      />

      {/* The 3D world, under everything. */}
      {useGL && (
        <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
          <Suspense fallback={null}>
            <HeroScene active={onScreen} labels={labels} onReady={onReady} onSettled={onSettled} onLost={onLost} />
          </Suspense>
        </div>
      )}

      {/* The sky field: it continues the photo's left edge, colour for colour. */}
      <div className="hero-field relative flex flex-col px-6 pt-10 pb-8 sm:px-10 lg:pl-28 lg:pr-12 lg:pt-[9vh]">
        <div ref={copy} className="hero-copy">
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
        <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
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
            href={asset(person.cv)}
            download
            className="readout inline-flex items-center rounded-full border border-ink px-5 py-3 text-ink transition-colors hover:border-signal hover:bg-signal hover:text-cloud-50"
          >
            <span className="sr-only">Download </span>CV ↓
          </a>
          <a
            href={person.links.github}
            className="readout text-ink underline decoration-storm-400 underline-offset-4 hover:decoration-signal"
          >
            GitHub ↗
          </a>
        </div>
        <ul className="readout mt-4 flex max-w-[24rem] flex-wrap gap-x-5 gap-y-1 text-[0.7rem] 2xl:max-w-none text-ink">
          {[`Now: ${person.now}`, person.openTo].map((x) => (
            <li key={x} className="flex items-center gap-2 whitespace-nowrap">
              <span aria-hidden="true" className="size-[6px] shrink-0 rounded-full bg-signal" />
              {x}
            </li>
          ))}
        </ul>
        <MotionToggle className="mt-8" />
        </div>
        {/* Three figures: stops on the way in, or a plain row without the 3D world. */}
        <ul className={useGL ? 'pointer-events-none absolute inset-0' : 'mt-9 grid max-w-md grid-cols-3 gap-4 lg:mt-auto lg:pb-6'}>
          {heroFacts.map((f, i) => (
            <li
              key={f.value}
              ref={(el) => {
                labels.current[i] = el
              }}
              className={useGL ? 'absolute top-0 left-0 opacity-0' : undefined}
            >
              {useGL ? (
                // It hangs to the left of its pole, whose foot is the stop: what is drawn there has
                // the right side. It is laid out at the size it has on arrival; the scene scales it
                // with distance and brings in the small print, which sits below the figure.
                <div className="absolute right-0 bottom-0 w-max pr-5 text-right" data-stop>
                  <span className="absolute top-0 right-0 w-[2px] bg-signal" data-pole />
                  <p className="text-[clamp(3rem,5.2vw,5.2rem)] leading-[0.9] tracking-[-0.02em] text-ink">{f.value}</p>
                  <p className="readout mt-2 text-ink" data-near>
                    {f.label}
                  </p>
                  <p className="absolute top-full right-5 mt-2 w-[24ch] text-balance text-[clamp(1.05rem,1.35vw,1.3rem)] leading-snug text-ink" data-here>
                    {f.detail}
                  </p>
                </div>
              ) : (
                <div className="border-l border-signal pl-3">
                  <p className="text-[clamp(1.6rem,2.3vw,2.3rem)] leading-none text-ink">{f.value}</p>
                  <p className="readout mt-1.5 text-[0.68rem] text-ink">{f.label}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {/* The photograph. */}
      <div className="hero-panel relative overflow-hidden max-lg:bg-[var(--sky0)]">
        <div className="hero-photo absolute inset-0">
          <HeroCss visible={mode !== 'webgl'} ghost={mode === 'loading'} />
          {!useGL && <FlightPath draw={settled} />}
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
      <div ref={haze} className="hero-haze pointer-events-none absolute inset-0 z-20 opacity-0" aria-hidden="true" />
    </section>
  )
}
