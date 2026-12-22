// WP-01 About: the story as a pinned scroll sequence. Each line is a beat: its
// words light up as you scroll, then the log advances to the next line.
// With reduced motion it is a plain, fully visible list. On desktop a small aircraft
// flies beside the text, and each line changes what is drawn around it.
import { lazy, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { about, aboutScenes } from '../content'
import { useCapabilities } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import Stage from '../scenes/Stage'
import SectionHead from './SectionHead'

const FlightScene = lazy(() => import('../scenes/FlightScene'))

// Unread words stay at 3:1 contrast or better (large text, WCAG AA).
const DIM = 0.55

export default function About() {
  const { motion, webgl3d } = useCapabilities()
  const use3d = motion && webgl3d
  const beat = useRef(0)
  const [line, setLine] = useState(0)
  const flight = useMemo(() => ({ beat }), [])
  const section = useRef<HTMLElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const counter = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    if (!motion || !section.current || !list.current) return
    const ctx = gsap.context(() => {
      const lines = gsap.utils.toArray<HTMLLIElement>('li', list.current)
      const words = lines.map((l) => l.querySelectorAll<HTMLSpanElement>('.w'))
      gsap.set(words.flat(), { opacity: DIM })

      // Keep the active line in the same place: shift the list by its offset.
      const offset = (i: number) => -(lines[i].offsetTop - lines[0].offsetTop)
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: section.current,
          start: 'top top',
          end: () => `+=${window.innerHeight * (lines.length * 0.75)}`,
          pin: true,
          scrub: 0.6,
          invalidateOnRefresh: true,
          onUpdate: (st) => {
            // The counter follows the line whose words are lighting up.
            const t = st.progress * tl.duration()
            let i = 0
            while (i + 1 < starts.length && t >= starts[i + 1]) i++
            if (counter.current) counter.current.textContent = String(i + 1).padStart(2, '0')
            beat.current = i
            setLine(i)
          },
        },
      })
      const starts: number[] = []
      lines.forEach((_, i) => {
        if (i > 0) {
          tl.to(list.current, { y: () => offset(i), duration: 0.35 }, '>')
          tl.to(words[i - 1], { opacity: DIM * 1.6, duration: 0.35 }, '<')
        }
        starts.push(tl.duration())
        tl.to(words[i], { opacity: 1, duration: 1, stagger: { amount: 0.9 } }, '>')
      })
      tl.to({}, { duration: 0.4 }) // hold the last line
    }, section)
    return () => ctx.revert()
  }, [motion])

  return (
    <section
      ref={section}
      id="about"
      aria-labelledby="about-h"
      className={`about-sky relative overflow-hidden px-6 sm:px-10 lg:pl-28 ${motion ? 'h-svh py-16' : 'py-24 lg:py-32'}`}
    >
      {use3d && (
        <>
          <Stage scene={FlightScene} sceneProps={flight} className="about-flight absolute inset-0" />
          <p className="readout absolute right-10 bottom-8 max-w-[40rem] text-right text-heather-800" aria-hidden="true">
            Illustration · {aboutScenes[line]}
          </p>
        </>
      )}
      <div className={`relative mx-auto flex max-w-6xl flex-col ${motion ? 'h-full' : ''}`}>
        <div className="flex items-end justify-between gap-6">
          <SectionHead n={1} id="about" title="About" />
          {motion && (
            <p className="readout text-heather-800" aria-hidden="true">
              Log <span ref={counter}>01</span> / {String(about.length).padStart(2, '0')}
            </p>
          )}
        </div>
        <div
          className={motion ? 'relative mt-4 flex-1 overflow-hidden pt-[22vh]' : 'mt-12'}
          // Earlier lines fade out as they rise toward the heading.
          style={motion ? { maskImage: 'linear-gradient(to bottom, transparent 0, #000 22vh)' } : undefined}
        >
          {motion && <span aria-hidden="true" className="absolute top-[calc(22vh+0.55em)] left-0 h-px w-4 bg-signal text-[clamp(1.7rem,3.6vw,3rem)]" />}
          <ol ref={list} className="space-y-[0.9em] text-[clamp(1.7rem,3.6vw,3rem)] leading-[1.12] tracking-[-0.01em]">
            {about.map((line) => (
              <li key={line} className={motion ? "max-w-[26ch] pl-8" : "max-w-[26ch]"}>
                {line.split(' ').map((w, i) => (
                  <span key={i} className="w">
                    {w}{' '}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
