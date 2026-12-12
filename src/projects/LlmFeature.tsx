// WP-04 opener: the LLM-guided quadcopter, full screen. On desktop with WebGL
// the stage is pinned while you scroll: the drone cut out of the hero photo
// gives way to the Sculta 3D model, which turns, explodes into labelled parts
// and reassembles. Elsewhere the stage shows the model's blueprint.
import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from 'react'
import Fallback from '../components/Fallback'
import { projects, quadParts } from '../content'
import { layers } from '../hero/layers'
import { asset } from '../lib/env'
import { useCapabilities, useInView } from '../lib/hooks'
import { gsap } from '../lib/scroll'
import TypedDemo from './TypedDemo'

const QuadScene = lazy(() => import('./QuadScene'))
const project = projects.find((p) => p.id === 'llm-quad')!

function fmt(ym: string) {
  const [y, m] = ym.split('-')
  return `${new Date(Number(y), Number(m) - 1).toLocaleString('en', { month: 'short' })} ${y}`
}

/** The drone exactly as it appears in the hero photo (the cut-out layer). */
function PhotoDrone({ className, style }: { className?: string; style?: React.CSSProperties }) {
  const [x0, y0, x1, y1] = layers.drone.bbox
  const w = x1 - x0
  const h = y1 - y0
  return (
    <div
      className={className}
      style={{
        aspectRatio: `${(w * layers.width) / (h * layers.height)}`,
        backgroundImage: `url(${asset('hero/drone.webp')})`,
        backgroundSize: `${100 / w}% ${100 / h}%`,
        backgroundPosition: `${(x0 / (1 - w)) * 100}% ${(y0 / (1 - h)) * 100}%`,
        backgroundRepeat: 'no-repeat',
        ...style,
      }}
    />
  )
}

function Blueprint() {
  return (
    <div className="mt-6">
      <img
        src={asset('blueprints/quad.svg')}
            width={1200}
            height={900}
        alt="Three-view blueprint of the quadcopter model: front, side, top and isometric views."
        className="w-full mix-blend-multiply"
        loading="lazy"
        onError={(e) => {
          // No drawing: hide the caption with it.
          const box = e.currentTarget.parentElement
          if (box) box.style.display = 'none'
        }}
      />
      <p className="readout mt-2 text-heather-800">Sculta model blueprint · approximate dimensions</p>
    </div>
  )
}

export default function LlmFeature() {
  const { motion, webgl3d } = useCapabilities()
  const use3d = motion && webgl3d
  const section = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const flat = useRef<HTMLDivElement>(null)
  const gl = useRef<HTMLDivElement>(null)
  const progress = useRef(0)
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  const labels = useRef<(HTMLElement | null)[]>([])
  const leaders = useRef<(SVGPathElement | null)[]>([])
  const near = useInView(stage, '600px 0px', true)
  const visible = useInView(stage, '0px')

  useLayoutEffect(() => {
    if (!use3d || !section.current) return
    const ctx = gsap.context(() => {
      gsap.timeline({
        scrollTrigger: {
          trigger: section.current,
          start: 'top top',
          end: () => `+=${window.innerHeight * 2.6}`,
          pin: true,
          scrub: 0.4,
          invalidateOnRefresh: true,
          onUpdate: (st) => {
            progress.current = st.progress
            // The photo's drone hands over to the model early in the sequence: it
            // fades out first, then the model fades in, so the two never show
            // together (they are not aligned pixel for pixel).
            const ramp = (a: number, b: number) => Math.min(1, Math.max(0, (st.progress - a) / (b - a)))
            if (flat.current) flat.current.style.opacity = String(1 - ramp(0.02, 0.08))
            if (gl.current) gl.current.style.opacity = String(ramp(0.07, 0.13))
          },
        },
      })
    }, section)
    return () => ctx.revert()
  }, [use3d])

  return (
    <section
      ref={section}
      id="projects"
      aria-labelledby="projects-h"
      className={`relative px-6 sm:px-10 lg:pl-28 ${use3d ? 'lg:h-svh' : ''} py-20 lg:py-0`}
    >
      <div className="mx-auto grid h-full max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-14">
        <div className="lg:py-10">
          <p className="readout text-heather-800">WP-04 · Projects · 01 — lead project</p>
          <h2 id="projects-h" className="sr-only">
            Projects
          </h2>
          <h3 className="mt-3 text-[clamp(2.1rem,3.8vw,3.1rem)] leading-[0.98] font-[450] tracking-[-0.015em]">{project.name}</h3>
          <p className="readout mt-4 text-heather-800">
            {project.kind} · {fmt(project.period!.start)} – {fmt(project.period!.end!)}
          </p>
          <p className="mt-4 text-[1.08rem] leading-snug">{project.summary}</p>
          {project.result && <p className="mt-3 text-[1.05rem] italic">{project.result}</p>}
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Hardware">
            {project.hardware?.map((h) => (
              <li key={h} className="readout rounded-sm border border-storm-400 px-2 py-1 text-ink">
                {h}
              </li>
            ))}
          </ul>
          <div className="mt-6">
            <TypedDemo lines={project.demo ?? []} note={project.demoNote} motion={motion} />
          </div>
        </div>

        {/* Stage */}
        <div ref={stage} className={`relative w-full ${use3d ? 'aspect-square lg:aspect-auto lg:h-[78svh]' : ''}`}>
          {use3d ? (
            <>
              {near && (
                <div
                  ref={(el) => {
                    gl.current = el
                    // Mounted late (a reload mid-sequence): start at the right opacity.
                    if (el) el.style.opacity = String(Math.min(1, Math.max(0, (progress.current - 0.07) / 0.06)))
                  }}
                  className="absolute inset-0"
                >
                <Fallback fallback={<Blueprint />}>
                  <Suspense fallback={null}>
                    <QuadScene active={visible} progress={progress} labels={labels} leaders={leaders} onReady={onReady} />
                  </Suspense>
                </Fallback>
                </div>
              )}
              <div ref={flat} className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true">
                <PhotoDrone className="w-[62%]" />
              </div>
              <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
                <defs>
                  <marker id="leader-dot" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7">
                    <circle cx="5" cy="5" r="4" fill="var(--color-signal)" />
                  </marker>
                </defs>
                {quadParts.map((p, i) => (
                  <path
                    key={p.prefix}
                    ref={(el) => {
                      leaders.current[i] = el
                    }}
                    fill="none"
                    stroke="var(--color-signal)"
                    strokeWidth={1}
                    markerStart="url(#leader-dot)"
                    style={{ opacity: 0 }}
                  />
                ))}
              </svg>
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                {quadParts.map((p, i) => (
                  <span
                    key={p.prefix}
                    ref={(el) => {
                      labels.current[i] = el
                    }}
                    className="readout absolute top-0 left-0 -translate-y-1/2 rounded-sm bg-cloud-50/90 px-1.5 py-0.5 whitespace-nowrap text-ink opacity-0"
                  >
                    {p.label}
                  </span>
                ))}
              </div>
              {ready && (
                <p className="readout absolute right-0 bottom-2 text-heather-800">
                  F450 frame from a GrabCAD community model · avionics modelled in Sculta · not a scan
                </p>
              )}
            </>
          ) : (
            <figure className="flex h-full flex-col">
              <PhotoDrone className="mx-auto w-[70%]" />
              <Blueprint />
            </figure>
          )}
          <ul className="sr-only">
            {quadParts.map((p) => (
              <li key={p.prefix}>{p.label}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
