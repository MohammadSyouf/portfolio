type Props = { n: number; id: string; title: string; kicker?: string; dark?: boolean }

/** Waypoint label + section title, shared by every section. */
export default function SectionHead({ n, id, title, kicker, dark }: Props) {
  return (
    <header>
      <p className={`readout ${dark ? 'text-storm-400' : 'text-heather-800'}`}>
        WP-{String(n).padStart(2, '0')}
        {kicker && <span> · {kicker}</span>}
      </p>
      <h2 id={`${id}-h`} className="mt-3 text-[clamp(2.2rem,4.5vw,3.6rem)] leading-none font-[450] tracking-[-0.015em]">
        {title}
      </h2>
    </header>
  )
}
