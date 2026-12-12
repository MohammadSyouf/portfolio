// How ResilientNav fits together, drawn from the project description in
// content.ts: sensors into the SDK, the SDK to the autopilot, the configurator
// feeding the SDK its strategy and the simulator flying it with faults.
const mono = { fontFamily: 'var(--font-mono)' } as const

function Box({ x, y, w, h, title, lines, accent }: { x: number; y: number; w: number; h: number; title: string; lines: string[]; accent?: boolean }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="none" stroke={accent ? 'var(--color-signal)' : 'var(--color-ink)'} strokeWidth={accent ? 1.6 : 1} />
      <text x={x + w / 2} y={y + 22} textAnchor="middle" fontSize="11.5" fontWeight="600" fill="var(--color-ink)" style={mono}>
        {title}
      </text>
      {lines.map((t, i) => (
        <text key={t} x={x + w / 2} y={y + 42 + i * 17} textAnchor="middle" fontSize="11.5" fill="var(--color-heather-800)" style={mono}>
          {t}
        </text>
      ))}
    </g>
  )
}

export default function RnDiagram() {
  const ink = 'var(--color-ink)'
  return (
    <svg
      viewBox="0 0 600 540"
      role="img"
      aria-label="Diagram. GNSS, inertial sensors, cameras and maps feed ResilientNav-SDK. The SDK outputs position and attitude with a measure of how far to trust them to the autopilot over MAVLink 2 or a ROS 2 bridge. ResilientNav-CFG gives the SDK its strategy bundle, and ResilientNav-SIM flies the SDK with injected GNSS faults."
      className="w-full"
    >
      <defs>
        <marker id="rn-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={ink} />
        </marker>
      </defs>

      {['GNSS', 'Inertial', 'Cameras', 'Maps'].map((t, i) => (
        <g key={t}>
          <rect x={10 + i * 150} y={10} width={130} height={40} fill="none" stroke={ink} strokeWidth={1} />
          <text x={75 + i * 150} y={35} textAnchor="middle" fontSize="11.5" fill={ink} style={mono}>
            {t}
          </text>
          <line x1={75 + i * 150} y1={50} x2={75 + i * 150} y2={90} stroke={ink} strokeWidth={1} />
        </g>
      ))}
      <line x1={75} y1={90} x2={525} y2={90} stroke={ink} strokeWidth={1} />
      <line x1={300} y1={90} x2={300} y2={128} stroke={ink} strokeWidth={1} markerEnd="url(#rn-arrow)" />

      <Box x={170} y={130} w={260} h={150} title="ResilientNav-SDK" lines={['fuses the sensors', 'monitors integrity', 'C++17 core, no heap']} accent />
      <Box x={10} y={150} w={130} h={110} title="ResilientNav-CFG" lines={['compiles the', 'strategy bundle', 'the SDK runs']} />
      <Box x={460} y={150} w={130} h={110} title="ResilientNav-SIM" lines={['flies it with', 'GNSS faults', 'injected']} />
      <line x1={140} y1={205} x2={168} y2={205} stroke={ink} strokeWidth={1} strokeDasharray="4 3" markerEnd="url(#rn-arrow)" />
      <line x1={460} y1={205} x2={432} y2={205} stroke={ink} strokeWidth={1} strokeDasharray="4 3" markerEnd="url(#rn-arrow)" />

      <line x1={300} y1={280} x2={300} y2={318} stroke={ink} strokeWidth={1} markerEnd="url(#rn-arrow)" />
      <Box x={150} y={320} w={300} h={64} title="Position and attitude" lines={['and how far to trust them']} />
      <line x1={300} y1={384} x2={300} y2={422} stroke={ink} strokeWidth={1} markerEnd="url(#rn-arrow)" />
      <Box x={150} y={424} w={300} h={64} title="Autopilot" lines={['MAVLink 2 · ROS 2 bridge']} />

      <text x={300} y={516} textAnchor="middle" fontSize="10.5" fill="var(--color-heather-800)" style={mono}>
        Runs on Cortex-M4F / M7 microcontrollers and Linux computers
      </text>
    </svg>
  )
}
