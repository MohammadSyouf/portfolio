// WP-02 Systems: the skills as a system diagram. Evidence nodes (the roles and
// projects where the CV shows each skill in use) sit on the left; the four
// skill groups on the right. Connectors are drawn from the live layout.
// Hover or focus any node to light up its connections; left alone, it steps through
// the projects by itself while it is on screen. The board tilts into place on arrival.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { evidence, skills } from '../content'
import { useCapabilities, useInView } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import SectionHead from './SectionHead'

type Edge = { from: string; to: string; d: string }
type Active = { kind: 'skill' | 'ev'; id: string } | null

const STEP_MS = 2600 // how long each project stays lit when the diagram plays by itself

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

/** Position inside `root`, from layout offsets: unlike a screen box it ignores the board's tilt. */
function place(el: HTMLElement, root: HTMLElement) {
  let x = 0
  let y = 0
  for (let n: HTMLElement | null = el; n && n !== root; n = n.offsetParent as HTMLElement | null) {
    x += n.offsetLeft
    y += n.offsetTop
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight }
}

export default function Skills() {
  const { motion } = useCapabilities()
  const section = useRef<HTMLElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState<Edge[]>([])
  const [picked, setPicked] = useState<Active>(null) // by the visitor
  const [step, setStep] = useState(0) // by the diagram itself
  const onScreen = useInView(wrap, '-25% 0px')
  const auto = motion && onScreen && !picked
  const active: Active = picked ?? (auto ? { kind: 'ev', id: evidence[step].id } : null)
  const [size, setSize] = useState({ w: 0, h: 0 })

  const usedBy = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const e of evidence) for (const s of e.skills) m.set(s, [...(m.get(s) ?? []), e.id])
    return m
  }, [])

  // Measure node positions and route a curve from each evidence node to each skill.
  const measure = useCallback(() => {
    const root = wrap.current
    if (!root) return
    setSize({ w: root.offsetWidth, h: root.offsetHeight })
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      setEdges([])
      return
    }
    const out: Edge[] = []
    for (const e of evidence) {
      const a = root.querySelector<HTMLElement>(`[data-ev="${e.id}"]`)
      if (!a) continue
      const ra = place(a, root)
      const x1 = ra.x + ra.w
      const y1 = ra.y + ra.h / 2
      for (const s of e.skills) {
        const b = root.querySelector<HTMLElement>(`[data-skill="${slug(s)}"]`)
        if (!b) continue
        const rb = place(b, root)
        const x2 = rb.x
        const y2 = rb.y + rb.h / 2
        const mx = x1 + (x2 - x1) * 0.45
        out.push({ from: e.id, to: s, d: `M${x1} ${y1}C${mx} ${y1},${mx} ${y2},${x2} ${y2}` })
      }
    }
    setEdges(out)
  }, [])

  useLayoutEffect(() => {
    measure()
  }, [measure])
  useEffect(() => {
    const ro = new ResizeObserver(() => measure())
    if (wrap.current) ro.observe(wrap.current)
    document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [measure])

  useEffect(() => {
    if (!auto) return
    const t = window.setInterval(() => setStep((n) => (n + 1) % evidence.length), STEP_MS)
    return () => window.clearInterval(t)
  }, [auto])

  // The board swings up to face the reader as the section arrives.
  useLayoutEffect(() => {
    if (!motion || !wrap.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        wrap.current,
        { rotateX: 26, y: 70, transformPerspective: 1400, transformOrigin: '50% 0%' },
        { rotateX: 0, y: 0, ease: 'none', scrollTrigger: { trigger: section.current, start: 'top 75%', end: 'top 5%', scrub: 0.5 } },
      )
    }, section)
    return () => ctx.revert()
  }, [motion])

  const isLit = (ev: string, skill: string) =>
    active !== null && ((active.kind === 'ev' && active.id === ev) || (active.kind === 'skill' && active.id === skill))
  const evLit = (id: string) =>
    active?.kind === 'ev' ? active.id === id : active?.kind === 'skill' ? (usedBy.get(active.id) ?? []).includes(id) : false
  const skillLit = (s: string) =>
    active?.kind === 'skill'
      ? active.id === s
      : active?.kind === 'ev'
        ? (evidence.find((e) => e.id === active.id)?.skills ?? []).includes(s)
        : false

  const hover = (a: Active) => ({
    onPointerEnter: () => setPicked(a),
    onPointerLeave: () => setPicked(null),
    onFocus: () => setPicked(a),
    onBlur: () => setPicked(null),
  })

  return (
    <section ref={section} id="skills" aria-labelledby="skills-h" className="dark-zone relative overflow-hidden bg-ink px-6 text-cloud-50 py-24 sm:px-10 lg:py-32 lg:pl-28">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-end justify-between gap-6">
          <SectionHead n={2} id="skills" title="Systems" kicker="skills, and where they were used" dark />
        </div>
        <p className="mt-6 max-w-[60ch] text-[1.05rem] leading-snug text-sky-200">
          Hover or focus a project to see the skills it used, or a skill to see where it was used.
        </p>

        <div ref={wrap} className="relative mt-14 grid gap-12 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-24">
          {/* Connectors */}
          <svg className="pointer-events-none absolute inset-0 hidden lg:block" width={size.w} height={size.h} aria-hidden="true">
            {edges.map((e) => {
              const lit = isLit(e.from, e.to)
              return (
                <g key={e.from + e.to}>
                  <path
                    d={e.d}
                    fill="none"
                    stroke={lit ? 'var(--color-signal-lift)' : 'var(--color-heather-600)'}
                    strokeWidth={lit ? 1.6 : 1}
                    strokeOpacity={active && !lit ? 0.3 : lit ? 0.85 : 0.6}
                    className="transition-[stroke-opacity] duration-300"
                  />
                  {lit && motion && (
                    <path
                      d={e.d}
                      pathLength={100}
                      fill="none"
                      stroke="var(--color-cloud-50)"
                      strokeWidth={2.6}
                      strokeLinecap="round"
                      strokeDasharray="3 97"
                      style={{ animation: 'signal-run 1.3s linear infinite' }}
                    />
                  )}
                </g>
              )
            })}
          </svg>

          {/* Evidence */}
          <div>
            <h3 className="readout border-b border-heather-600 pb-2 text-storm-400">Used in</h3>
            <ul className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:gap-3">
              {evidence.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    data-ev={e.id}
                    {...hover({ kind: 'ev', id: e.id })}
                    aria-describedby={`ev-${e.id}`}
                    className={`readout relative z-10 rounded-sm border px-3 py-2 text-left transition-colors ${
                      evLit(e.id) ? 'border-signal-lift bg-signal text-cloud-50' : 'border-storm-400 bg-ink text-cloud-50'
                    }`}
                  >
                    {e.label}
                  </button>
                  <span id={`ev-${e.id}`} className="sr-only">
                    Skills: {e.skills.join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Skill groups */}
          <div className="grid gap-10 sm:grid-cols-2">
            {Object.entries(skills).map(([group, items]) => (
              <div key={group}>
                <h3 className="readout border-b border-heather-600 pb-2 text-storm-400">{group}</h3>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {items.map((s) => {
                    const where = usedBy.get(s)
                    return (
                      <li key={s}>
                        <button
                          type="button"
                          data-skill={slug(s)}
                          {...hover({ kind: 'skill', id: s })}
                          aria-describedby={where ? `sk-${slug(s)}` : undefined}
                          className={`relative z-10 rounded-full border px-3 py-1 text-[0.95rem] transition-colors ${
                            skillLit(s)
                              ? 'border-signal-lift bg-signal text-cloud-50'
                              : where
                                ? 'border-storm-400 bg-ink text-cloud-50'
                                : 'border-heather-800 bg-ink text-storm-400'
                          }`}
                        >
                          {s}
                        </button>
                        {where && (
                          <span id={`sk-${slug(s)}`} className="sr-only">
                            Used in: {where.map((id) => evidence.find((e) => e.id === id)?.label).join(', ')}
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
