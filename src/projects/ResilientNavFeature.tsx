// WP-04 · 01: ResilientNav, the first project, full screen. A tour video captured from the simulator
// is revealed by a scan pass beside the text; the text says what the
// project is, what problem it solves, what its parts do, where it runs and what
// has been shown (labelled as simulation and emulation).
import { useLayoutEffect, useRef } from 'react'
import { projects } from '../content'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import SimVideo from './SimVideo'

const project = projects.find((p) => p.id === 'resilientnav')!

export default function ResilientNavFeature() {
  const { motion } = useCapabilities()
  const root = useRef<HTMLElement>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!motion || !sheet.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        sheet.current,
        { clipPath: 'inset(0 100% 0 0)' },
        {
          clipPath: 'inset(0 0% 0 0)',
          ease: 'none',
          scrollTrigger: { trigger: root.current, start: 'top 75%', end: 'top 15%', scrub: 0.5 },
        },
      )
      gsap.utils.toArray<HTMLElement>('[data-part]').forEach((el) => {
        gsap.from(el, {
          opacity: 0,
          y: 18,
          duration: 0.7,
          ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 88%' },
        })
      })
    }, root)
    return () => ctx.revert()
  }, [motion])

  return (
    <article
      ref={root}
      aria-labelledby="rn-h"
      className="relative px-6 py-24 sm:px-10 lg:min-h-svh lg:pl-28 lg:py-28"
    >
      <div className="mx-auto grid w-full max-w-6xl items-start gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
        {/* The drawing stays in view while the text scrolls past it. */}
        <div className="relative lg:sticky lg:top-24">
          <div ref={sheet} className="relative">
            <SimVideo />
          </div>
          <p className="readout mt-2 text-heather-800">
            Video · ResilientNav-SIM, captured from the simulator. The SDK and the configurator are coming soon.
          </p>
          <p className="mt-1 text-[0.85rem] leading-snug text-heather-800">
            Scenery © swisstopo (swissALTI3D, swissIMAGE). Some aircraft and vehicle models are third-party community assets used under their own licences.
          </p>
        </div>

        <div>
          <p className="readout text-heather-800">WP-04 · Projects · 01</p>
          <div className="mt-3 flex items-center gap-4">
            {/* The project's own mark: a ring with a dotted gap (the lost signal) around a heading arrow. */}
            <img
              src={asset('brand/resilientnav-mark.svg')}
              width={120}
              height={120}
              alt=""
              aria-hidden="true"
              className="h-14 w-14 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]"
              onError={(e) => (e.currentTarget.style.display = 'none')}
            />
            <h3 id="rn-h" className="text-[clamp(2.2rem,4.4vw,3.6rem)] leading-[0.98] font-[450] tracking-[-0.015em]">
              {project.name}
            </h3>
          </div>
          <p className="readout mt-4 text-heather-800">{project.kind}</p>

          <p className="mt-6 text-[clamp(1.35rem,2vw,1.7rem)] leading-tight italic">{project.tagline}</p>
          <p className="mt-4 text-[1.1rem] leading-snug">{project.summary}</p>

          <div className="mt-6 border-l-2 border-signal pl-4">
            <p className="readout text-heather-800">The problem</p>
            <p className="mt-1 text-[1.05rem] leading-snug">{project.problem}</p>
          </div>

          <p className="readout mt-10 text-heather-800">Three products, one contract</p>
          <ol className="mt-4 space-y-7">
            {project.parts?.map((x, i) => (
              <li key={x.name} data-part className="grid grid-cols-[2.5rem_1fr] gap-3">
                <span className="readout pt-1 text-signal">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h4 className="readout flex flex-wrap items-baseline gap-x-3 text-ink">
                    {x.name}
                    {x.status && (
                      <span className="rounded-sm border border-signal px-2 py-0.5 text-signal">{x.status}</span>
                    )}
                  </h4>
                  <p className="mt-1 text-[1.05rem] leading-snug">{x.text}</p>
                  {x.tags && (
                    <ul className="mt-3 flex flex-wrap gap-2" aria-label={`${x.name} contents`}>
                      {x.tags.map((t) => (
                        <li key={t} className="readout rounded-sm border border-storm-400 px-2 py-1 text-ink">
                          {t}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>

          {project.runsOn && (
            <div data-part className="mt-10">
              <p className="readout text-heather-800">Runs on</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {project.runsOn.map((t) => (
                  <li key={t} className="readout rounded-sm border border-storm-400 px-2 py-1 text-ink">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {project.testing && (
            <div data-part className="mt-8">
              <p className="readout text-heather-800">How it is tested</p>
              <p className="mt-1 text-[1.05rem] leading-snug">{project.testing}</p>
            </div>
          )}

          {project.evidence && (
            <div data-part className="mt-8">
              <p className="readout text-heather-800">What the SDK has shown so far</p>
              <dl className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {project.evidence.map((e) => (
                  <div key={e.value} className="border-t border-storm-400 pt-2">
                    <dt className="text-[clamp(1.8rem,2.6vw,2.3rem)] leading-none font-[450] tracking-[-0.01em]">{e.value}</dt>
                    <dd className="mt-2 text-[0.98rem] leading-snug text-heather-800">{e.label}</dd>
                  </div>
                ))}
              </dl>
              {project.evidenceNote && <p className="readout mt-4 text-heather-800">{project.evidenceNote}</p>}
            </div>
          )}

          {project.links.length > 0 && (
            <ul className="mt-8 flex gap-4">
              {project.links.map((l) => (
                <li key={l.href}>
                  <a className="readout underline underline-offset-4" href={l.href}>
                    {l.label} ↗
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </article>
  )
}
