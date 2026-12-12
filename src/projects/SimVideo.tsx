// The ResilientNav-SIM tour: a muted loop captured from the simulator itself (tools/sim_video/).
// It plays only while it is on screen, has a visible pause button, and with reduced motion it
// shows the poster until the visitor presses play. If the file is missing, nothing is drawn.
import { useEffect, useRef, useState } from 'react'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'

type Cue = { start: number; chapter: number; of: number; label: string; text: string }

export default function SimVideo() {
  const { motion } = useCapabilities()
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  // null: follow the system motion setting until the visitor presses the button.
  const [choice, setChoice] = useState<boolean | null>(null)
  const wantsPlay = choice ?? motion
  const [onScreen, setOnScreen] = useState(false)
  const [near, setNear] = useState(false)
  const [cues, setCues] = useState<Cue[]>([])
  const [cue, setCue] = useState<Cue | null>(null)

  // Load the file only when the section is close; play only while it is mostly visible.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const lazy = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '600px' })
    const vis = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.35 })
    lazy.observe(el)
    vis.observe(el)
    return () => {
      lazy.disconnect()
      vis.disconnect()
    }
  }, [])

  // The captions as text, for screens narrower than the desktop layout (the band is cropped there).
  useEffect(() => {
    if (!near) return
    fetch(asset('video/sim-tour-cues.json'))
      .then((r) => (r.ok ? r.json() : []))
      .then(setCues)
      .catch(() => setCues([]))
  }, [near])

  const playing = wantsPlay && onScreen
  useEffect(() => {
    const v = video.current
    if (!v || !near) return
    if (playing) v.play().catch(() => setChoice(false))
    else v.pause()
  }, [playing, near])

  if (failed) return null

  const onTime = () => {
    const t = video.current?.currentTime ?? 0
    let next: Cue | null = null
    for (const c of cues) if (c.start <= t) next = c
    setCue((prev) => (prev?.text === next?.text ? prev : next))
  }

  const button = (cls: string) => (
    <button
      type="button"
      onClick={() => setChoice(!wantsPlay)}
      aria-pressed={wantsPlay}
      style={{ fontSize: '0.68rem' }}
      className={`readout rounded-sm border border-storm-400 bg-cloud-50 px-2 py-1 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 ${cls}`}
    >
      {wantsPlay ? 'Pause video' : 'Play video'}
    </button>
  )

  return (
    <div ref={box}>
      <div className="relative overflow-hidden rounded-sm border border-storm-400 bg-cloud-50">
        {/* Wide screens show the whole frame, caption band included. Narrower ones crop the band away
            (object-top) and show the same caption as text below, where it can be read. */}
        <video
          ref={video}
          className="block aspect-video w-full object-cover object-top lg:aspect-[1280/864]"
          poster={asset('video/sim-tour-poster.jpg')}
          src={near ? asset('video/sim-tour.mp4') : undefined}
          muted
          loop
          playsInline
          preload="none"
          aria-label="A tour of the ResilientNav simulator, captured from the simulator: aircraft and terrain, environments, the mission planner, GNSS fault scenarios, weather, sensor models, cameras, mission setup, sensor mounting and the sensor and calibration lab. Each chapter has a caption."
          onTimeUpdate={onTime}
          onError={() => near && setFailed(true)}
        />
        {button('absolute right-[3.75%] bottom-[9.3%] hidden lg:block')}
      </div>
      <div className="mt-3 flex items-start justify-between gap-4 lg:hidden">
        <div className="min-h-[5.6rem]">
          {cue && (
            <>
              <p className="readout text-heather-800">
                Sim {String(cue.chapter).padStart(2, '0')}/{cue.of} · {cue.label}
              </p>
              <p className="mt-1 text-[1.05rem] leading-snug">{cue.text}</p>
            </>
          )}
        </div>
        {button('shrink-0')}
      </div>
    </div>
  )
}
