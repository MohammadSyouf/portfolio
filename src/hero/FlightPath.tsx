// The red dashed flight path: from the drone, down to the road, then along the
// crack in the asphalt toward the viewer. Coordinates are fractions of the photo.
import { crack, layers } from './layers'

const VW = 300
const VH = 400 // the photo is 3:4

function catmullRom(points: [number, number][]): string {
  const p = points.map(([x, y]) => [x * VW, y * VH] as const)
  let d = `M ${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]
    const p1 = p[i]
    const p2 = p[i + 1]
    const p3 = p[Math.min(p.length - 1, i + 2)]
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
  }
  return d
}

type Props = { draw: boolean }

export default function FlightPath({ draw }: Props) {
  const [ax, ay] = layers.drone.anchor
  // Leave the drone's landing gear, drop to the road, then follow the crack.
  const pts: [number, number][] = [[ax, ay + 0.01], [ax + 0.01, (ay + crack[0][1]) / 2], ...crack]
  const d = catmullRom(pts)
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox={`0 0 ${VW} ${VH}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <mask id="path-reveal" maskUnits="userSpaceOnUse">
          <path
            d={d}
            pathLength={1}
            fill="none"
            stroke="white"
            strokeWidth={8}
            strokeDasharray="1 1"
            style={{
              strokeDashoffset: draw ? 0 : 1,
              transition: 'stroke-dashoffset 2.2s cubic-bezier(.45,.05,.25,1)',
            }}
          />
        </mask>
      </defs>
      <path
        d={d}
        fill="none"
        stroke="var(--color-signal)"
        strokeWidth={1.6}
        strokeDasharray="5 4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        mask="url(#path-reveal)"
      />
      {/* Waypoint ring under the drone. */}
      <circle
        cx={ax * VW}
        cy={(ay + 0.01) * VH}
        r={3.2}
        fill="none"
        stroke="var(--color-signal)"
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
        style={{ opacity: draw ? 1 : 0, transition: 'opacity .6s' }}
      />
    </svg>
  )
}
