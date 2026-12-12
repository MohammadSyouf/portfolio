// The ResilientNav-SIM tour: a muted loop captured from the simulator itself (tools/sim_video/).
// It plays only while it is on screen, has a visible pause button, and with reduced motion it
// shows the poster until the visitor presses play. If the file is missing, nothing is drawn.
import { useEffect, useRef, useState } from 'react'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'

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

  const playing = wantsPlay && onScreen
  useEffect(() => {
    const v = video.current
    if (!v || !near) return
    if (playing) v.play().catch(() => setChoice(false))
    else v.pause()
  }, [playing, near])

  if (failed) return null
  return (
    <div ref={box} className="relative overflow-hidden rounded-sm border border-storm-400 bg-ink">
      <video
        ref={video}
        className="block aspect-video w-full"
        poster={asset('video/sim-tour-poster.jpg')}
        src={near ? asset('video/sim-tour.mp4') : undefined}
        muted
        loop
        playsInline
        preload="none"
        aria-label="A tour of the ResilientNav simulator, captured from the simulator: aircraft and terrain, environments, mission planner, GNSS fault scenarios, weather, lidar, cameras, mission setup and the sensor and calibration lab."
        onError={() => near && setFailed(true)}
      />
      <button
        type="button"
        onClick={() => setChoice(!wantsPlay)}
        aria-pressed={wantsPlay}
        className="readout absolute right-2 bottom-2 rounded-sm bg-ink/80 px-3 py-2 text-cloud-50 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {wantsPlay ? 'Pause video' : 'Play video'}
      </button>
    </div>
  )
}
