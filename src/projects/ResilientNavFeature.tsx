// WP-04 · 02: ResilientNav, full screen with a blueprint. The Sculta drawing of
// the three-layer stack (SDK, SIM, CFG) is revealed by a scan pass as the
// section scrolls in and stays beside the text; the text says what the project
// is, what problem it solves, what its three parts do, where it runs and what
// has been shown (labelled as simulation and emulation).
import { useLayoutEffect, useRef } from 'react'
import { projects } from '../content'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'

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
            <img
              src={asset('blueprints/stack.svg')}
              width={1200}
              height={900}
              alt="Blueprint of an abstract three-layer stack, one plate each for the SDK, the simulator and the configurator."
              className="w-full mix-blend-multiply"
              loading="lazy"
              onError={(e) => {
                // No drawing: hide the whole column, caption included.
                const col = e.currentTarget.parentElement?.parentElement
                if (col) col.style.display = 'none'
              }}
            />
          </div>
          <p className="readout mt-2 text-heather-800">Illustration · Sculta drawing of an abstract stack</p>
        </div>

        <div>
          <p className="readout text-heather-800">WP-04 · Projects · 02</p>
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
                  <h4 className="readout text-ink">{x.name}</h4>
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
              <p className="readout text-heather-800">What it has shown</p>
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
