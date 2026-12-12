// A terminal that types each command, then the flight action it maps to.
// Screen readers get the full transcript at once; the typing is visual only.
import { useEffect, useRef, useState } from 'react'
import type { DemoLine } from '../content'
import { useInView } from '../lib/hooks'

type Props = { lines: readonly DemoLine[]; note?: string; motion: boolean }

const CHAR_MS = 38
const PAUSE_MS = 520

export default function TypedDemo({ lines, note, motion }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const seen = useInView(box, '0px 0px -25% 0px', true)
  // Progress as (line, chars typed in that line's command, action shown).
  const [step, setStep] = useState({ line: motion ? 0 : lines.length, chars: 0, action: false })

  useEffect(() => {
    if (!motion || !seen || step.line >= lines.length) return
    const cmd = lines[step.line].command
    let t: number
    if (step.chars < cmd.length) t = window.setTimeout(() => setStep((s) => ({ ...s, chars: s.chars + 1 })), CHAR_MS)
    else if (!step.action) t = window.setTimeout(() => setStep((s) => ({ ...s, action: true })), PAUSE_MS * 0.6)
    else t = window.setTimeout(() => setStep((s) => ({ line: s.line + 1, chars: 0, action: false })), PAUSE_MS)
    return () => window.clearTimeout(t)
  }, [motion, seen, step, lines])

  return (
    <figure className="dark-zone rounded-md bg-ink p-5 text-cloud-50 shadow-[0_20px_60px_-30px_rgba(35,38,46,0.6)]">
      <div className="readout mb-4 flex items-center justify-between text-storm-400">
        <span>Natural language → flight action</span>
        <span aria-hidden="true">PX4 · UART</span>
      </div>
      <div ref={box} aria-hidden="true" className="min-h-[8.75rem] font-mono text-[0.88rem] leading-relaxed">
        {lines.map((l, i) => {
          if (i > step.line) return null
          const typing = i === step.line
          const text = typing ? l.command.slice(0, step.chars) : l.command
          const showAction = !typing || step.action
          return (
            <p key={l.command} className="flex flex-wrap gap-x-3">
              <span>
                <span className="text-storm-400">&gt; </span>
                {text}
                {typing && !step.action && <span className="ml-0.5 inline-block h-[1.05em] w-[0.55em] translate-y-[0.18em] animate-pulse bg-cloud-50" />}
              </span>
              {showAction && <span className="text-signal-soft">→ {l.action}</span>}
            </p>
          )
        })}
      </div>
      <ul className="sr-only">
        {lines.map((l) => (
          <li key={l.command}>
            Command “{l.command}” runs {l.action}.
          </li>
        ))}
      </ul>
      {note && <figcaption className="mt-4 border-t border-charcoal-900 pt-3 text-sm italic text-storm-400">{note}</figcaption>}
    </figure>
  )
}
