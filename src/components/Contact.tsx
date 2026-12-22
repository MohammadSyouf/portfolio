// WP-05 Contact: the trajectory ends in a lock-on. When the section arrives a
// globe turns to Amman, the satellites above it link up one by one, the readout
// types "Signal acquired", and the links sit on magnetic buttons (fine pointers only; off with reduced motion).
import { lazy, useEffect, useRef, useState, type ReactNode } from 'react'
import { person } from '../content'
import { asset } from '../lib/env'
import { useCapabilities, useInView } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import Stage from '../scenes/Stage'
import SectionHead from './SectionHead'

const GlobeScene = lazy(() => import('../scenes/GlobeScene'))
const NONE = {}

const STATUS = 'Signal acquired'
const YEAR = new Date().getFullYear()

// Without WebGL: a plain lock-on mark.
const RETICLE = (
  <svg viewBox="-100 -100 200 218" className="mx-auto w-56 lg:w-80" aria-hidden="true">
    <circle r="78" fill="none" stroke="var(--color-storm-400)" strokeWidth="1" strokeDasharray="2 6" />
    <circle r="52" fill="none" stroke="var(--color-cloud-50)" strokeWidth="1.2" />
    {[0, 90, 180, 270].map((a) => (
      <line
        key={a}
        x1="0"
        y1="-96"
        x2="0"
        y2="-62"
        stroke="var(--color-cloud-50)"
        strokeWidth="1.4"
        transform={`rotate(${a})`}
      />
    ))}
    <g>
      <circle r="7" fill="var(--color-signal-lift)" />
      <circle r="16" fill="none" stroke="var(--color-signal-lift)" strokeWidth="1.2" />
    </g>
    <text y="112" textAnchor="middle" className="fill-storm-400 font-mono text-[7px] tracking-[0.2em]">
      {person.coords.lat.toFixed(2)}°N {person.coords.lon.toFixed(2)}°E
    </text>
  </svg>
)

function Magnetic({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const el = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = el.current
    if (!node || !enabled || !window.matchMedia('(pointer: fine)').matches) return
    const xTo = gsap.quickTo(node, 'x', { duration: 0.5, ease: 'power3.out' })
    const yTo = gsap.quickTo(node, 'y', { duration: 0.5, ease: 'power3.out' })
    const move = (e: PointerEvent) => {
      const r = node.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2)
      const dy = e.clientY - (r.top + r.height / 2)
      const reach = Math.max(r.width, r.height) * 0.9
      const pull = Math.hypot(dx, dy) < reach ? 0.3 : 0
      xTo(dx * pull)
      yTo(dy * pull)
    }
    const leave = () => {
      xTo(0)
      yTo(0)
    }
    window.addEventListener('pointermove', move, { passive: true })
    node.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      node.removeEventListener('pointerleave', leave)
      gsap.killTweensOf(node)
    }
  }, [enabled])
  return (
    <span ref={el} className="inline-block will-change-transform">
      {children}
    </span>
  )
}

export default function Contact() {
  const { motion, webgl } = useCapabilities()
  const root = useRef<HTMLElement>(null)
  const seen = useInView(root, '0px 0px -35% 0px', true)
  const [typed, setTyped] = useState(motion ? 0 : STATUS.length)
  const [copied, setCopied] = useState(false)

  // Status readout types out after the lock.
  useEffect(() => {
    if (!motion || !seen || typed >= STATUS.length) return
    const t = window.setTimeout(() => setTyped((n) => n + 1), typed === 0 ? 2600 : 55)
    return () => window.clearTimeout(t)
  }, [motion, seen, typed])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(person.links.email)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const btn =
    'readout inline-flex items-center gap-2 rounded-full px-6 py-4 transition-colors focus-visible:outline-signal-lift'

  return (
    <section
      ref={root}
      id="contact"
      aria-labelledby="contact-h"
      className="dark-zone relative overflow-hidden bg-ink px-6 pt-28 pb-16 text-cloud-50 sm:px-10 lg:pl-28"
    >
      <div className="mx-auto grid max-w-6xl gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center lg:gap-8">
        <div>
          <SectionHead n={5} id="contact" title="Let's talk" dark />
          <p className="readout mt-6 h-5 text-signal-soft" aria-live="polite">
            <span className="sr-only">{typed >= STATUS.length ? STATUS : ''}</span>
            <span aria-hidden="true">
              {STATUS.slice(0, typed)}
              {typed < STATUS.length && seen && motion && <span className="animate-pulse">▍</span>}
            </span>
          </p>
          <p className="mt-6 max-w-[34ch] text-[clamp(1.4rem,2.6vw,2.1rem)] leading-snug">
            Building navigation for robots that have to keep going when GPS doesn't? I'd like to hear about it.
          </p>
          <p className="mt-5 max-w-[46ch] text-[1.1rem] leading-snug text-sky-200">
            Currently {person.now}. {person.openToLong}
          </p>

          <ul className="mt-12 flex flex-wrap items-center gap-4">
            <li>
              <Magnetic enabled={motion}>
                <a className={`${btn} bg-cloud-50 text-ink hover:bg-sky-200`} href={`mailto:${person.links.email}`}>
                  Email ↗<span className="sr-only">: {person.links.email}</span>
                </a>
              </Magnetic>
            </li>
            <li>
              <Magnetic enabled={motion}>
                <a className={`${btn} border border-storm-400 hover:border-cloud-50`} href={person.links.linkedin}>
                  LinkedIn ↗
                </a>
              </Magnetic>
            </li>
            <li>
              <Magnetic enabled={motion}>
                <a className={`${btn} border border-storm-400 hover:border-cloud-50`} href={person.links.github}>
                  GitHub ↗
                </a>
              </Magnetic>
            </li>
            <li>
              <Magnetic enabled={motion}>
                <a className={`${btn} border border-storm-400 hover:border-cloud-50`} href={asset(person.cv)} download>
                  Download CV ↓
                </a>
              </Magnetic>
            </li>
          </ul>
          <p className="mt-6 flex flex-wrap items-center gap-3 font-mono text-sm text-storm-400">
            {person.links.email}
            <button type="button" onClick={copy} className="readout rounded-sm border border-charcoal-900 px-2 py-1 text-cloud-50 hover:border-storm-400">
              {copied ? 'Copied' : 'Copy'}
            </button>
          </p>
        </div>

        {webgl ? (
          <figure>
            <Stage scene={GlobeScene} sceneProps={NONE} className="relative mx-auto aspect-square w-full max-w-[38rem]" fallback={RETICLE} />
            <figcaption className="readout mt-4 text-center text-storm-400">
              Navigation satellites above {person.coords.label} · {person.coords.lat.toFixed(2)}°N {person.coords.lon.toFixed(2)}°E
              <span className="block">Illustration</span>
            </figcaption>
          </figure>
        ) : (
          RETICLE
        )}
      </div>

      <footer className="mx-auto mt-28 flex max-w-6xl flex-wrap justify-between gap-4 border-t border-charcoal-900 pt-6">
        <p className="readout text-storm-400">
          © {YEAR} {person.name} · {person.location}
        </p>
        <p className="readout text-storm-400">End of log</p>
      </footer>
    </section>
  )
}
