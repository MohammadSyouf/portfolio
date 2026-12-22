// WP-04 · 03+: the other projects as an editorial log, not a card grid. Each
// entry is a numbered waypoint with alternating alignment along a thin line, and
// a small working model of the idea stands on its open side.
import { lazy, useLayoutEffect, useMemo, useRef } from 'react'
import { projects, type Project } from '../content'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import Stage from '../scenes/Stage'

const ProjectScene = lazy(() => import('../scenes/ProjectScene'))

const rest = projects.filter((p) => !p.feature)

function fmt(ym: string) {
  const [y, m] = ym.split('-')
  return `${new Date(Number(y), Number(m) - 1).toLocaleString('en', { month: 'short' })} ${y}`
}

function Model({ id, scene }: { id: string; scene: NonNullable<Project['scene']> }) {
  const { motion, webgl } = useCapabilities()
  const sceneProps = useMemo(() => ({ id }), [id])
  if (!webgl) return null
  return (
    <figure>
      <Stage scene={ProjectScene} sceneProps={sceneProps} className="project-stage relative aspect-[5/4] w-full" />
      <figcaption className="readout mt-2 text-heather-800">
        {motion && <span className="block text-ink">{scene.hint}</span>}
        {scene.caption}
      </figcaption>
    </figure>
  )
}

export default function ProjectList() {
  const { motion } = useCapabilities()
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!motion) return
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('[data-proj]').forEach((el) => {
        gsap.from(el, {
          opacity: 0,
          y: 30,
          rotateX: -12,
          transformPerspective: 1100,
          transformOrigin: '50% 0%',
          duration: 0.9,
          ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 85%' },
        })
      })
    }, root)
    return () => ctx.revert()
  }, [motion])

  return (
    <div ref={root} className="px-6 pt-8 pb-28 sm:px-10 lg:pl-28">
      <div className="mx-auto max-w-6xl">
        <p className="readout border-b border-storm-400 pb-2 text-heather-800">More from the log</p>
        <ol className="mt-4">
          {rest.map((p, i) => (
            <li
              key={p.id}
              data-proj
              className={`grid gap-4 border-b border-storm-400/60 py-14 md:grid-cols-12 md:items-center md:gap-8`}
            >
              <div className="md:col-span-2 md:self-start">
                <p className="font-mono text-[clamp(2.4rem,5vw,4rem)] leading-none text-heather-600" aria-hidden="true">
                  {String(i + 3).padStart(2, '0')}
                </p>
                {p.period && (
                  <p className="readout mt-3 text-heather-800">
                    {fmt(p.period.start)} – {p.period.end ? fmt(p.period.end) : 'ongoing'}
                  </p>
                )}
              </div>
              <div className={`md:col-span-5 md:self-start ${i % 2 ? 'md:order-3' : ''}`}>
                <h3 className="text-[clamp(1.8rem,3vw,2.6rem)] leading-tight text-balance">{p.name}</h3>
                {p.kind && <p className="readout mt-3 text-heather-800">{p.kind}</p>}
                <p className="mt-3 max-w-[60ch] text-[1.1rem] leading-snug">{p.summary}</p>
                {p.result && (
                  <p className="readout mt-4 inline-flex items-center gap-2 text-ink">
                    <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-signal" />
                    {p.result}
                  </p>
                )}
                {p.photo && (
                  <figure className="mt-8 w-full max-w-[17rem] -rotate-1">
                    <img
                      src={asset(`${p.photo.src}-480.webp`)}
                      srcSet={`${asset(`${p.photo.src}-480.webp`)} 480w, ${asset(`${p.photo.src}.webp`)} ${p.photo.width}w`}
                      sizes="17rem"
                      width={p.photo.width}
                      height={p.photo.height}
                      alt={p.photo.alt}
                      loading="lazy"
                      className="block w-full rounded-sm border-[6px] border-cloud-50 shadow-[0_10px_30px_-12px_rgba(35,38,46,0.55)]"
                      onError={(e) => {
                        // No photo: hide the caption with it.
                        const f = e.currentTarget.parentElement
                        if (f) f.style.display = 'none'
                      }}
                    />
                    <figcaption className="readout mt-2 text-heather-800">{p.photo.caption}</figcaption>
                  </figure>
                )}
                {p.links.length > 0 && (
                  <ul className="mt-4 flex gap-4">
                    {p.links.map((l) => (
                      <li key={l.href}>
                        <a className="readout underline underline-offset-4" href={l.href}>
                          {l.label} ↗
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {p.scene && (
                <div className="md:order-2 md:col-span-5">
                  <Model id={p.id} scene={p.scene} />
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
