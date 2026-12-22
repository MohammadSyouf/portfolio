// Fixed waypoint navigation on the left (desktop). Each section is a waypoint.
import { useEffect, useState } from 'react'
import { waypoints } from '../content'
import { scrollToId } from '../lib/scroll'

// sections: bumped when the sections below the hero mount, to observe them.
export default function WaypointRail({ sections }: { sections: boolean }) {
  const [current, setCurrent] = useState<string>(waypoints[0].id)

  useEffect(() => {
    const els = waypoints.map((w) => document.getElementById(w.id)).filter((e): e is HTMLElement => !!e)
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setCurrent(e.target.id)
      },
      { rootMargin: '-45% 0px -50% 0px' },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [sections])

  return (
    <nav aria-label="Sections" className="fixed top-1/2 left-6 z-40 hidden -translate-y-1/2 lg:block">
      <ol className="relative flex flex-col gap-5 before:absolute before:top-1 before:bottom-1 before:left-[5px] before:w-px before:bg-storm-400">
        {waypoints.map((w, i) => {
          // Systems and Contact are dark: lighten the numbers there.
          const dark = current === 'contact' || current === 'skills'
          const on = w.id === current
          return (
            <li key={w.id}>
              <a
                href={`#${w.id}`}
                aria-current={on ? 'location' : undefined}
                onClick={(e) => {
                  e.preventDefault()
                  scrollToId(w.id)
                }}
                className={`group readout relative flex items-center gap-3 ${dark ? 'text-storm-400' : 'text-heather-800'}`}
              >
                <span
                  aria-hidden="true"
                  className={`block size-[11px] rounded-full border transition-colors ${
                    on ? 'border-signal bg-signal' : 'border-storm-400 bg-cloud-50 group-hover:border-ink'
                  }`}
                />
                <span className={on ? (dark ? 'text-cloud-50' : 'text-ink') : ''}>{String(i).padStart(2, '0')}</span>
                <span
                  // Labels appear on hover or focus only, so they never sit on top of page text.
                  className="rounded-sm bg-cloud-50 px-1.5 py-0.5 text-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  {w.label}
                </span>
              </a>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
