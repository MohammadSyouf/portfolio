// WP-02 Systems: the skills as a system diagram. Evidence nodes (the roles and
// projects where the CV shows each skill in use) sit on the left; the four
// skill groups on the right. Connectors are drawn from the live layout.
// Hover or focus any node to light up its connections.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { evidence, skills } from '../content'
import { asset } from '../lib/env'
import SectionHead from './SectionHead'

type Edge = { from: string; to: string; d: string }
type Active = { kind: 'skill' | 'ev'; id: string } | null

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-')

export default function Skills() {
  const wrap = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState<Edge[]>([])
  const [active, setActive] = useState<Active>(null)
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
    const box = root.getBoundingClientRect()
    setSize({ w: box.width, h: box.height })
    if (!window.matchMedia('(min-width: 1024px)').matches) {
      setEdges([])
      return
    }
    const out: Edge[] = []
    for (const e of evidence) {
      const a = root.querySelector<HTMLElement>(`[data-ev="${e.id}"]`)
      if (!a) continue
      const ra = a.getBoundingClientRect()
      const x1 = ra.right - box.left
      const y1 = ra.top + ra.height / 2 - box.top
      for (const s of e.skills) {
        const b = root.querySelector<HTMLElement>(`[data-skill="${slug(s)}"]`)
        if (!b) continue
        const rb = b.getBoundingClientRect()
        const x2 = rb.left - box.left
        const y2 = rb.top + rb.height / 2 - box.top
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
    onPointerEnter: () => setActive(a),
    onPointerLeave: () => setActive(null),
    onFocus: () => setActive(a),
    onBlur: () => setActive(null),
  })

  return (
    <section id="skills" aria-labelledby="skills-h" className="relative px-6 py-24 sm:px-10 lg:py-32 lg:pl-28">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-end justify-between gap-6">
          <SectionHead n={2} id="skills" title="Systems" kicker="skills, and where they were used" />
          <img
            src={asset('blueprints/imu.svg')}
            width={1200}
            height={900}
            alt=""
            aria-hidden="true"
            className="hidden w-56 opacity-70 mix-blend-multiply lg:block"
            loading="lazy"
            onError={(e) => (e.currentTarget.style.display = 'none')}
          />
        </div>
        <p className="mt-6 max-w-[60ch] text-[1.05rem] leading-snug text-heather-800">
          Hover or focus a project to see the skills it used, or a skill to see where it was used. Only links stated
          in the CV are drawn.
        </p>

        <div ref={wrap} className="relative mt-14 grid gap-12 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] lg:gap-24">
          {/* Connectors */}
          <svg className="pointer-events-none absolute inset-0 hidden lg:block" width={size.w} height={size.h} aria-hidden="true">
            {edges.map((e) => {
              const lit = isLit(e.from, e.to)
              return (
                <path
                  key={e.from + e.to}
                  d={e.d}
                  fill="none"
                  stroke={lit ? 'var(--color-signal)' : 'var(--color-storm-400)'}
                  strokeWidth={lit ? 1.6 : 1}
                  strokeOpacity={active && !lit ? 0.18 : lit ? 1 : 0.55}
                  className="transition-[stroke-opacity] duration-200"
                />
              )
            })}
          </svg>

          {/* Evidence */}
          <div>
            <h3 className="readout border-b border-storm-400 pb-2 text-heather-800">Used in</h3>
            <ul className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:gap-3">
              {evidence.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    data-ev={e.id}
                    {...hover({ kind: 'ev', id: e.id })}
                    aria-describedby={`ev-${e.id}`}
                    className={`readout relative z-10 rounded-sm border px-3 py-2 text-left transition-colors ${
                      evLit(e.id) ? 'border-signal bg-signal text-cloud-50' : 'border-ink bg-cloud-50 text-ink'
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
                <h3 className="readout border-b border-storm-400 pb-2 text-heather-800">{group}</h3>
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
                              ? 'border-signal bg-signal text-cloud-50'
                              : where
                                ? 'border-ink bg-cloud-50 text-ink'
                                : 'border-storm-400 bg-cloud-50 text-heather-800'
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
