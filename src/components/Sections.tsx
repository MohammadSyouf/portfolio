// Phase 2 sections: all content, readable and accessible, in the final type and
// palette. Phase 3 replaces each with its full treatment (scroll typography,
// system diagram, road timeline, 3D quadcopter, blueprints, signal-acquired).
import type { ReactNode } from 'react'
import { about, education, experience, honors, person, projects, skills } from '../content'

const YEAR = new Date().getFullYear()

function fmt(ym: string): string {
  const [y, m] = ym.split('-')
  if (!m) return y
  return `${new Date(Number(y), Number(m) - 1).toLocaleString('en', { month: 'short' })} ${y}`
}

function Waypoint({ n, id, title, dark, children }: { n: number; id: string; title: string; dark?: boolean; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-h`}
      className={`relative px-6 py-24 sm:px-10 lg:py-32 lg:pl-28 ${dark ? 'dark-zone bg-ink text-cloud-50' : ''}`}
    >
      <div className="mx-auto max-w-5xl">
        <p className={`readout ${dark ? 'text-storm-400' : 'text-heather-800'}`}>WP-{String(n).padStart(2, '0')}</p>
        <h2 id={`${id}-h`} className="mt-3 text-[clamp(2.2rem,4.5vw,3.6rem)] leading-none font-[450] tracking-[-0.015em]">
          {title}
        </h2>
        <div className="mt-12">{children}</div>
      </div>
    </section>
  )
}

export default function Sections() {
  return (
    <>
      <Waypoint n={1} id="about" title="About">
        <div className="space-y-6">
          {about.map((line) => (
            <p key={line} className="max-w-[30ch] text-[clamp(1.5rem,3vw,2.4rem)] leading-[1.15]">
              {line}
            </p>
          ))}
        </div>
      </Waypoint>

      <Waypoint n={2} id="skills" title="Systems">
        <div className="grid gap-10 sm:grid-cols-2">
          {Object.entries(skills).map(([group, items]) => (
            <div key={group}>
              <h3 className="readout border-b border-storm-400 pb-2 text-heather-800">{group}</h3>
              <ul className="mt-4 flex flex-wrap gap-2">
                {items.map((s) => (
                  <li key={s} className="rounded-full border border-storm-400 px-3 py-1 text-[0.95rem]">
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Waypoint>

      <Waypoint n={3} id="experience" title="Flight log">
        <ol className="space-y-16 border-l border-asphalt-300 pl-8">
          {experience.map((r) => (
            <li key={r.role + r.org} className="relative">
              <span aria-hidden="true" className="absolute top-2 -left-[37px] size-[9px] rounded-full bg-signal" />
              <p className="readout text-heather-800">
                {fmt(r.start)} – {fmt(r.end)} · {r.place}
              </p>
              <h3 className="mt-2 text-2xl leading-tight">
                {r.role} <span className="italic text-heather-800">· {r.org}</span>
              </h3>
              {r.items.map((it, i) => (
                <div key={i} className="mt-5">
                  {it.name && <h4 className="text-lg font-semibold">{it.name}</h4>}
                  <ul className="mt-2 max-w-[68ch] list-disc space-y-1.5 pl-5 text-[1.05rem] leading-snug">
                    {it.points.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </li>
          ))}
          <li className="relative">
            <span aria-hidden="true" className="absolute top-2 -left-[37px] size-[9px] rounded-full border border-ink bg-cloud-50" />
            <p className="readout text-heather-800">
              {education.start} – {education.end} · {education.place}
            </p>
            <h3 className="mt-2 text-2xl leading-tight">
              {education.degree} <span className="italic text-heather-800">· {education.school}</span>
            </h3>
            <p className="mt-2 text-[1.05rem]">GPA {education.gpa}</p>
            <ul className="mt-4 space-y-1 text-[1.05rem]">
              {honors.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </li>
        </ol>
      </Waypoint>

      <Waypoint n={4} id="projects" title="Projects">
        <div className="space-y-16">
          {projects.map((p) => (
            <article key={p.id} className="max-w-[68ch]">
              {p.period && (
                <p className="readout text-heather-800">
                  {fmt(p.period.start)} – {p.period.end ? fmt(p.period.end) : 'ongoing'}
                </p>
              )}
              {p.kind && <p className="readout text-heather-800">{p.kind}</p>}
              <h3 className="mt-2 text-3xl leading-tight">{p.name}</h3>
              <p className="mt-3 text-[1.1rem] leading-snug">{p.summary}</p>
              {p.parts && (
                <dl className="mt-4 space-y-2">
                  {p.parts.map((x) => (
                    <div key={x.name}>
                      <dt className="readout text-heather-800">{x.name}</dt>
                      <dd className="text-[1.05rem] leading-snug">{x.text}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {p.demo && (
                <figure className="mt-6 rounded-md bg-ink p-5 font-mono text-[0.85rem] text-cloud-50">
                  {p.demo.map((d) => (
                    <p key={d.command}>
                      <span className="text-storm-400">&gt; </span>
                      {d.command} <span className="text-storm-400">→</span>{' '}
                      <span className="text-[#e8a0ab]">{d.action}</span>
                    </p>
                  ))}
                  {p.demoNote && <figcaption className="mt-3 font-serif text-sm text-storm-400 italic">{p.demoNote}</figcaption>}
                </figure>
              )}
              {p.result && <p className="mt-3 italic">{p.result}</p>}
            </article>
          ))}
        </div>
      </Waypoint>

      <Waypoint n={5} id="contact" title="Signal acquired" dark>
        <p className="max-w-[32ch] text-[clamp(1.4rem,2.6vw,2rem)] leading-snug">
          Building navigation for robots that have to keep going without GPS? Let's talk.
        </p>
        <ul className="mt-10 flex flex-wrap gap-4">
          <li>
            <a className="readout inline-block rounded-full bg-cloud-50 px-5 py-3 text-ink hover:bg-sky-200" href={`mailto:${person.links.email}`}>
              {person.links.email}
            </a>
          </li>
          <li>
            <a className="readout inline-block rounded-full border border-storm-400 px-5 py-3 hover:border-cloud-50" href={person.links.linkedin}>
              LinkedIn ↗
            </a>
          </li>
          <li>
            <a className="readout inline-block rounded-full border border-storm-400 px-5 py-3 hover:border-cloud-50" href={person.links.github}>
              GitHub ↗
            </a>
          </li>
        </ul>
        <p className="readout mt-24 text-storm-400">
          © {YEAR} {person.name} · {person.location}
        </p>
      </Waypoint>
    </>
  )
}
