// A 3D replay of one simulated flight (tools/make_replay.py): the Thun circuit with GNSS denied,
// from ResilientNav-SIM. White is the simulator's true path, red is the SDK's solution as
// recorded in that run. Drag to look around, scrub the time, follow the aircraft. Loaded only when
// the section is near; with no 3D (phones, no WebGL) or missing files it draws nothing.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { asset } from '../lib/env'
import { useCapabilities } from '../lib/hooks'
import type { Ctl, Flight } from './ReplayScene'

const ReplayScene = lazy(() => import('./ReplayScene'))

const SPEEDS = [10, 30, 90]

function at(ts: number[], vs: number[], t: number) {
  let best = 0
  for (let i = 0; i < ts.length; i++) {
    if (Math.abs(ts[i] - t) < Math.abs(ts[best] - t)) best = i
  }
  return vs[best]
}

export default function FlightReplay() {
  const { motion, webgl3d } = useCapabilities()
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [onScreen, setOnScreen] = useState(false)
  const [f, setF] = useState<Flight | null>(null)
  const [failed, setFailed] = useState(false)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [follow, setFollow] = useState(false)
  const ctl = useRef<Ctl>({ t: 0, playing: false, speed: SPEEDS[1], follow: false, resetView: 0 })

  useEffect(() => {
    const el = box.current
    if (!el) return
    const lazyIo = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '700px' })
    const vis = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.3 })
    lazyIo.observe(el)
    vis.observe(el)
    return () => {
      lazyIo.disconnect()
      vis.disconnect()
    }
  }, [webgl3d])

  useEffect(() => {
    if (!near || !webgl3d) return
    fetch(asset('replay/flight.json'))
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Flight) => {
        // Reduced motion: start paused at the moment the error is largest, so the still view tells the story.
        const start = motion ? 0 : d.denied_s[1]
        ctl.current.t = start
        setT(start)
        setF(d)
        setPlaying(motion)
      })
      .catch(() => setFailed(true))
  }, [near, webgl3d, motion])

  useEffect(() => {
    ctl.current.playing = playing && onScreen
    ctl.current.speed = SPEEDS[speed]
    ctl.current.follow = follow
  }, [playing, onScreen, speed, follow])

  const onTick = useCallback((v: number) => setT(v), [])

  const stats = useMemo(() => {
    if (!f) return null
    const [d0, d1] = f.denied_s
    let worst = 0
    let worstT = d0
    f.sdk.t.forEach((x, i) => {
      if (x >= d0 && x <= d1 + 2 && f.sdk.err[i] > worst) {
        worst = f.sdk.err[i]
        worstT = x
      }
    })
    const after = at(f.sdk.t, f.sdk.err, d1 + 15)
    const before = at(f.sdk.t, f.sdk.err, d0 - 5)
    const W = 1000
    const H = 56
    const top = 340
    const pts = f.sdk.t
      .map((x, i) => `${((x / f.duration_s) * W).toFixed(1)},${(H - Math.min(f.sdk.err[i], top) / top * (H - 4)).toFixed(1)}`)
      .join(' ')
    return { worst, worstT, after, before, pts, W, H, top }
  }, [f])

  if (!webgl3d || failed) return null

  const [d0, d1] = f?.denied_s ?? [0, 0]
  const denied = t >= d0 && t <= d1
  const err = f ? at(f.sdk.t, f.sdk.err, t) : 0
  const m = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <section ref={box} aria-labelledby="replay-h" className="mt-14">
      <h4 id="replay-h" className="text-[clamp(1.5rem,2.4vw,2rem)] leading-tight font-[450]">
        When GNSS is lost: a replay
      </h4>
      <p className="mt-2 max-w-3xl text-[1.05rem] leading-snug">
        One simulated flight, the Thun circuit with GNSS denied for {f ? Math.round(d1 - d0) : 80} seconds. The white line
        is the true path; the red line and dot are the SDK&rsquo;s position. Drag to look around, or scrub the time.
      </p>

      <div className="relative mt-5 overflow-hidden rounded-sm bg-ink text-cloud-50" style={{ aspectRatio: '16 / 8.6', minHeight: 420 }}>
        {f && (
          <Suspense fallback={null}>
            <ReplayScene f={f} ctl={ctl} active={onScreen && near} onTick={onTick} />
          </Suspense>
        )}
        {!f && <p className="readout absolute inset-0 grid place-items-center text-storm-400">Loading the flight…</p>}

        {/* Readouts */}
        <div className="readout pointer-events-none absolute top-3 left-4 space-y-1 text-cloud-50">
          <p>
            t {m(t)} / {f ? m(f.duration_s) : '–'}
          </p>
          <p className={denied ? 'text-signal-soft' : ''}>GNSS {denied ? 'denied' : 'available'}</p>
          <p>
            Position error <span className={err > 30 ? 'text-signal-soft' : ''}>{err.toFixed(0)} m</span>
          </p>
        </div>
        <ul className="readout pointer-events-none absolute top-3 right-4 space-y-1 text-cloud-50">
          <li className="flex items-center justify-end gap-2">
            True path <span className="inline-block h-0.5 w-5 bg-cloud-50" />
          </li>
          <li className="flex items-center justify-end gap-2">
            SDK solution <span className="inline-block h-2 w-2 rounded-full bg-signal-lift" />
          </li>
        </ul>

        {/* Controls */}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink via-ink/85 to-transparent px-4 pt-8 pb-3">
          {stats && f && (
            <p className="readout pointer-events-none mb-0.5 text-cloud-50">Position error, 0 to {stats.top} m · shaded: GNSS denied</p>
          )}
          {stats && f && (
            <svg viewBox={`0 0 ${stats.W} ${stats.H}`} preserveAspectRatio="none" className="h-10 w-full" aria-hidden="true">
              <rect x={(d0 / f.duration_s) * stats.W} y="0" width={((d1 - d0) / f.duration_s) * stats.W} height={stats.H} fill="#d0485a" opacity="0.22" />
              <polyline points={stats.pts} fill="none" stroke="#e8a0ab" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
              <line x1={(t / f.duration_s) * stats.W} x2={(t / f.duration_s) * stats.W} y1="0" y2={stats.H} stroke="#dfe1e6" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              className="readout rounded-sm border border-cloud-50/60 px-3 py-1 hover:bg-cloud-50/10"
              onClick={() => setPlaying((p) => !p)}
              aria-pressed={playing}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <input
              type="range"
              className="min-w-40 flex-1 accent-signal-lift"
              min={0}
              max={f?.duration_s ?? 1}
              step={0.5}
              value={t}
              aria-label="Flight time in seconds"
              onChange={(e) => {
                const v = Number(e.target.value)
                ctl.current.t = v
                setT(v)
              }}
            />
            <div role="group" aria-label="Playback speed" className="readout flex items-center gap-1">
              {SPEEDS.map((s, i) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={speed === i}
                  onClick={() => setSpeed(i)}
                  className={`rounded-sm px-2 py-1 ${speed === i ? 'bg-cloud-50 text-ink' : 'hover:bg-cloud-50/10'}`}
                >
                  {s}×
                </button>
              ))}
            </div>
            <button
              type="button"
              className="readout rounded-sm border border-cloud-50/60 px-3 py-1 hover:bg-cloud-50/10"
              aria-pressed={follow}
              onClick={() => setFollow((v) => !v)}
            >
              Follow
            </button>
            <button
              type="button"
              className="readout rounded-sm border border-cloud-50/60 px-3 py-1 hover:bg-cloud-50/10"
              onClick={() => {
                setFollow(false)
                ctl.current.resetView += 1
              }}
            >
              Overview
            </button>
          </div>
        </div>
      </div>

      {stats && f && (
        <p className="sr-only">
          Simulated flight of {Math.round(f.duration_s)} seconds. GNSS was denied from {Math.round(d0)} to {Math.round(d1)}{' '}
          seconds. In that window the SDK position drifted from the true path by up to {Math.round(stats.worst)} metres, and
          was {Math.round(stats.after)} metres off 15 seconds after the fix returned.
        </p>
      )}
      <p className="readout mt-2 max-w-4xl text-heather-800">
        Replay · ResilientNav-SIM, Thun circuit with GNSS denied, Cessna 182. The red line is the SDK solution as recorded in that run
        (an earlier SDK build, which has changed since). The line along the bottom of the view is the horizontal error against the
        true path
        {stats && f ? `: ${Math.round(stats.worst)} m at its worst, ${Math.round(stats.after)} m fifteen seconds after GNSS returned` : ''}.
        Terrain © swisstopo (swissALTI3D).
      </p>
    </section>
  )
}
