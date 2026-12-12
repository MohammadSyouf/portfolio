// WP-03 Flight log: experience and education along the road. A strip of
// asphalt runs down the left; the red trajectory, jagged like the crack in the
// hero photo, draws itself down the log as you scroll.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { education, experience, honors } from '../content'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import SectionHead from './SectionHead'

function fmt(ym: string): string {
  const [y, m] = ym.split('-')
  if (!m) return y
  return `${new Date(Number(y), Number(m) - 1).toLocaleString('en', { month: 'short' })} ${y}`
}

function months(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number)
  const [yb, mb] = b.split('-').map(Number)
  return (yb - ya) * 12 + (mb - ma) + 1
}

// A crack: a jagged line down the strip, deterministic (seeded) so it never jumps.
function crackPath(h: number, w: number): string {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  let x = w / 2
  let d = `M${x.toFixed(1)} 0`
  for (let y = 18; y < h; y += 14 + Math.abs(rnd()) * 22) {
    x = Math.max(4, Math.min(w - 4, x + rnd() * 5))
    d += `L${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return d + `L${x.toFixed(1)} ${h}`
}

const ROAD = 26 // strip width, px

export default function Timeline() {
  const { motion } = useCapabilities()
  const list = useRef<HTMLOListElement>(null)
  const path = useRef<SVGPathElement>(null)
  const [h, setH] = useState(0)

  useEffect(() => {
    const el = list.current
    if (!el) return
    const ro = new ResizeObserver(() => setH(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const d = useMemo(() => (h ? crackPath(h, ROAD) : ''), [h])

  useLayoutEffect(() => {
    if (!motion || !path.current || !d) return
    const len = path.current.getTotalLength()
    const ctx = gsap.context(() => {
      gsap.fromTo(
        path.current,
        { strokeDasharray: len, strokeDashoffset: len },
        {
          strokeDashoffset: 0,
          ease: 'none',
          scrollTrigger: { trigger: list.current, start: 'top 70%', end: 'bottom 70%', scrub: 0.5 },
        },
      )
      gsap.utils.toArray<HTMLElement>('[data-wp]', list.current).forEach((el) => {
        gsap.from(el, {
          opacity: 0,
          y: 24,
          duration: 0.7,
          ease: 'power2.out',
          scrollTrigger: { trigger: el, start: 'top 82%', toggleActions: 'play none none none' },
        })
      })
    })
    return () => ctx.revert()
  }, [motion, d])

  return (
    <section id="experience" aria-labelledby="experience-h" className="relative px-6 py-24 sm:px-10 lg:py-32 lg:pl-28">
      <div className="mx-auto max-w-6xl">
        <SectionHead n={3} id="experience" title="Flight log" kicker="experience & education" />

        <div className="relative mt-16">
          {/* The road and its trajectory */}
          <div aria-hidden="true" className="absolute top-0 bottom-0 left-0" style={{ width: ROAD }}>
            <div className="absolute inset-0 rounded-full bg-asphalt-300/55" />
            {d && (
              <svg className="absolute inset-0" width={ROAD} height={h} viewBox={`0 0 ${ROAD} ${h}`}>
                <path d={d} fill="none" stroke="var(--color-heather-600)" strokeOpacity={0.35} strokeWidth={1} />
                <path ref={path} d={d} fill="none" stroke="var(--color-signal)" strokeWidth={1.6} strokeLinejoin="round" />
              </svg>
            )}
          </div>

          <ol ref={list} className="space-y-20 pl-14 sm:pl-20">
            {experience.map((r) => (
              <li key={r.role + r.org} data-wp className="relative">
                <Marker />
                <p className="readout text-heather-800">
                  {fmt(r.start)} – {fmt(r.end)} · {months(r.start, r.end)} months · {r.place}
                </p>
                <h3 className="mt-2 text-[clamp(1.6rem,2.6vw,2.1rem)] leading-tight">{r.role}</h3>
                <p className="mt-1 text-xl italic text-heather-800">{r.org}</p>
                <div className={r.items.length > 1 ? 'mt-6 grid gap-8 md:grid-cols-2' : 'mt-4'}>
                  {r.items.map((it, i) => (
                    <div key={i} className={r.items.length > 1 && i === 0 ? 'md:col-span-2' : ''}>
                      {it.name && <h4 className="readout text-ink">{it.name}</h4>}
                      <ul className="mt-2 max-w-[62ch] space-y-1.5 text-[1.05rem] leading-snug">
                        {it.points.map((p) => (
                          <li key={p} className="relative pl-4 before:absolute before:top-[0.6em] before:left-0 before:h-px before:w-2 before:bg-storm-400">
                            {p}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </li>
            ))}

            <li data-wp className="relative">
              <Marker hollow />
              <p className="readout text-heather-800">
                {education.start} – {education.end} · {education.place}
              </p>
              <h3 className="mt-2 text-[clamp(1.6rem,2.6vw,2.1rem)] leading-tight">{education.degree}</h3>
              <p className="mt-1 text-xl italic text-heather-800">{education.school}</p>
              <p className="readout mt-4 text-ink">GPA {education.gpa}</p>
              <h4 className="readout mt-8 text-heather-800">Honors</h4>
              <ul className="mt-2 space-y-1.5 text-[1.05rem] leading-snug">
                {honors.map((x) => (
                  <li key={x} className="relative pl-4 before:absolute before:top-[0.6em] before:left-0 before:h-px before:w-2 before:bg-signal">
                    {x}
                  </li>
                ))}
              </ul>
            </li>
          </ol>
        </div>
      </div>
    </section>
  )
}

function Marker({ hollow }: { hollow?: boolean }) {
  // Sits on the road strip, level with the date line.
  return (
    <span
      aria-hidden="true"
      className={`absolute top-[0.15rem] size-[14px] rounded-full border-2 border-signal -left-[calc(3.5rem-6px)] sm:-left-[calc(5rem-6px)] ${
        hollow ? 'bg-cloud-50' : 'bg-signal'
      }`}
    />
  )
}
