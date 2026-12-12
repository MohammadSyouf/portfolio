// WP-04 · 02: ResilientNav, full screen with a blueprint. The Sculta drawing of
// the three-layer stack (SDK, SIM, CFG) is revealed by a scan pass as the
// section scrolls in; each layer's description sits beside it.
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
      gsap.from('[data-part]', {
        opacity: 0,
        x: 24,
        stagger: 0.12,
        duration: 0.7,
        ease: 'power2.out',
        scrollTrigger: { trigger: root.current, start: 'top 55%' },
      })
    }, root)
    return () => ctx.revert()
  }, [motion])

  return (
    <article
      ref={root}
      aria-labelledby="rn-h"
      className="relative flex min-h-svh items-center px-6 py-24 sm:px-10 lg:pl-28"
    >
      <div className="mx-auto grid w-full max-w-6xl items-center gap-12 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="relative">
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
          <h3 id="rn-h" className="mt-3 text-[clamp(2.2rem,4.4vw,3.6rem)] leading-[0.98] font-[450] tracking-[-0.015em]">
            {project.name}
          </h3>
          <p className="readout mt-4 text-heather-800">{project.kind}</p>
          <p className="mt-5 text-[1.15rem] leading-snug">{project.summary}</p>
          <ol className="mt-8 space-y-6">
            {project.parts?.map((x, i) => (
              <li key={x.name} data-part className="grid grid-cols-[2.5rem_1fr] gap-3">
                <span className="readout pt-1 text-signal">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h4 className="readout text-ink">{x.name}</h4>
                  <p className="mt-1 text-[1.05rem] leading-snug">{x.text}</p>
                </div>
              </li>
            ))}
          </ol>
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
