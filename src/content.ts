// All site copy lives here. Every fact comes from Mohammad's CV (2026 edition) or
// from his own answers; nothing is invented. A field that is `null` has not been
// supplied yet, and the UI hides it rather than showing a placeholder.
//
// To update the site later, edit this file and push: the deploy workflow rebuilds.

export type Link = { label: string; href: string }

export const person = {
  name: 'Mohammad Al-Syouf',
  title: 'Computer & Flight Navigation Engineer',
  location: 'Amman, Jordan',
  coords: { lat: 31.95, lon: 35.93, label: 'AMMAN' },
  tagline:
    'Navigation and embedded systems for UAVs, from 1 kHz GNSS/INS on bare metal to visual positioning without GPS.',
  // What he does now, and what he is open to: under the buttons in the hero, and in Contact.
  now: 'VLSI Engineer at HTU',
  openTo: 'Looking for ResilientNav partners',
  openToLong: 'Looking for ResilientNav partners: UAV makers, pilot customers and investors.',
  cv: 'Mohammad_Al-Syouf_CV.pdf', // in public/; made from tools/cv/cv.html
  links: {
    email: 'mohamadalsyouf15@gmail.com',
    github: 'https://github.com/MohammadSyouf',
    linkedin: 'https://www.linkedin.com/in/mohammad-al-syouf-27a72a201/',
  },
} as const

// The stops on the hero's map, in the order the camera reaches them. `detail` shows at the stop. Each figure is from the CV (see experience, below).
export const heroFacts = [
  { value: '1 kHz', label: 'GNSS/INS output', detail: 'MARSNAV: 24 states, five sensors fused on bare-metal PIC firmware.' },
  { value: '20+ h', label: 'validated flight', detail: 'Flown on real fixed-wing aircraft, now a commercial product.' },
  { value: '< 15 m', label: 'RMS error without GPS', detail: 'Position from a camera alone, up to 1,000 m above ground.' },
] as const

export const about = [
  'I build the software that tells a drone where it is.',
  'At MARS Robotics I designed MARSNAV: a 24-state GNSS/INS that fuses five sensors at 1 kHz on bare-metal PIC firmware.',
  'It was validated over 20+ hours of fixed-wing flight and now ships as a commercial product.',
  'When GPS is gone, I use cameras: a visual positioning system holding under 15 m RMS error at up to 1,000 m AGL.',
  'Now I am building ResilientNav, an SDK, simulator and configurator for GPS and GPS-denied resilient navigation.',
] as const

// One caption per About line, for the 3D flight drawn beside it.
export const aboutScenes = [
  'Position and attitude, solved in flight',
  'Grey: raw GPS fixes. Red: the fused track',
  'One track, held over a long flight',
  'No GPS: the camera matches the ground below',
  'The shell is the uncertainty: it grows until the next fix',
] as const

export type ExperienceItem = {
  name: string | null
  points: readonly string[]
  /** The 3D model shown beside the item (src/scenes/MarsnavScene.tsx). */
  model?: { id: 'marsnav'; name: string; hint: string }
}
export type Photo = { src: string; alt: string; caption: string; width: number; height: number }
export type Role = {
  role: string
  org: string
  place: string
  start: string | null // YYYY-MM; null: not supplied, and not shown
  end: string | null // null: the current job
  items: readonly ExperienceItem[]
  photo?: Photo // shown beside the entry
}

export const experience: readonly Role[] = [
  {
    role: 'VLSI Engineer',
    org: 'Al Hussein Technical University (HTU)',
    place: 'Amman, Jordan',
    start: '2026-12',
    end: null,
    items: [
      {
        name: null,
        points: ['In training to work on OSRV, a new RISC-V processor developed by Orion VLSI Technologies.'],
      },
    ],
  },
  {
    role: 'R&D Navigation & Embedded Engineer',
    org: 'MARS Robotics',
    place: 'Irbid, Jordan',
    start: '2024-10',
    end: '2026-11',
    items: [
      {
        name: 'MARSNAV: 24-state GNSS/INS',
        points: [
          'Designed and delivered a production-ready 24-state GNSS/INS in Embedded C on bare-metal PIC firmware.',
          '1 kHz output via ESKF fusion of gyroscope, accelerometer, magnetometer, barometer and GPS.',
          'Integrated UART, SPI and I2C sensors; validated over 20+ hours of real fixed-wing flight.',
          'Commercially deployed as a MARS Robotics product.',
        ],
        model: { id: 'marsnav', name: 'MARSNAV GNSS/INS 100', hint: 'Move across it: it reads its own attitude' },
      },
      {
        name: 'Visual Positioning System (GPS-denied)',
        points: [
          'Camera-based positioning independent of GPS: RMS error below 15 m at altitudes up to 1,000 m AGL.',
          '70 Hz output on an NVIDIA Jetson Orin NX.',
          'Integrated into the onboard navigation stack as a resilient source in GPS-degraded conditions.',
        ],
      },
      {
        name: '7-state AHRS',
        points: [
          'EKF fusion of gyroscope, accelerometer and magnetometer on embedded hardware.',
          'The foundation MARSNAV was built on.',
        ],
      },
    ],
  },
  {
    role: 'Intern, Orange Summer Challenge 2023 (AIoT)',
    org: 'Orange Digital Center',
    place: 'Amman, Jordan',
    start: '2023-07',
    end: '2023-10',
    photo: {
      src: 'photos/orange-award',
      alt: 'Two members of team BaGuard in black team shirts hold the winner\'s cheque of the Orange Summer Challenge 2023, 1000 JOD, in front of the event screen.',
      caption: 'Winners of the Orange Summer Challenge 2023 (AIoT), 10 October 2023',
      width: 960,
      height: 720,
    },
    items: [
      {
        name: null,
        points: [
          'Winner, Orange Summer Challenge 2023 (AIoT), with team BaGuard.',
          'Built embedded sensor data pipelines and AI/edge-processing algorithms for IoT devices on constrained hardware.',
          'Worked in agile team sprints.',
        ],
      },
    ],
  },
  {
    role: 'Instructor',
    org: 'Jordan University of Science and Technology',
    place: 'Irbid, Jordan',
    start: '2022-12',
    end: '2023-03',
    items: [
      {
        name: null,
        points: [
          'Delivered a 27-hour "Introduction to Arduino" course at the Center of Excellence for Innovative Projects.',
        ],
      },
    ],
  },
]

export const education = {
  degree: 'BSc Computer Engineering',
  school: 'Jordan University of Science and Technology',
  place: 'Irbid, Jordan',
  start: '2020',
  end: '2025',
  gpa: '3.50 / 4.0',
} as const

export const honors = [
  "Dean's Honor List (three times), JUST",
  'First Place, Best Design Award: Faculty of Engineering Robotics Challenge (FFRC)',
  'Third Place, Best Design Award: Jordan National Sumo Contest',
] as const

export const skills: Record<string, readonly string[]> = {
  'Navigation & estimation': [
    'GNSS/INS',
    'AHRS',
    'KF / EKF / ESKF / MSCKF',
    'State estimation',
    'Visual positioning / GPS-denied navigation',
    'Control theory',
    'Modeling & simulation',
  ],
  'Embedded & firmware': [
    'Embedded C/C++',
    'Bare-metal & RTOS',
    'Interrupts, timers, DMA, PWM, ADC, GPIO',
    'PIC',
    'ARM Cortex-M (STM32)',
    'AVR',
    'UART, SPI, I2C, CAN, USB',
    'FPGA (Verilog)',
    'Code optimization',
  ],
  'Robotics & vision': [
    'UAV development (PX4)',
    'ROS',
    'SIL / HIL / PIL testing',
    'Image processing',
    'Computer vision',
    'NVIDIA Jetson',
  ],
  'Tools & hardware': [
    'C',
    'C++',
    'Python',
    'MATLAB / Simulink',
    'MPLAB X',
    'STM32CubeIDE',
    'PlatformIO',
    'Proteus',
    'Quartus Prime',
    'Oscilloscope',
    'Logic analyzer',
    'JTAG/SWD',
    'Electronics design & troubleshooting',
    'Sensor integration',
    'Git & GitHub',
  ],
}

// Where each skill was used. An edge links a skill to a role or project; skills
// without one are listed with no edge.
export const evidence: readonly { id: string; label: string; skills: readonly string[] }[] = [
  {
    id: 'marsnav',
    label: '24-state GNSS/INS',
    skills: [
      'GNSS/INS',
      'KF / EKF / ESKF / MSCKF',
      'State estimation',
      'Embedded C/C++',
      'C',
      'C++',
      'Python',
      'MATLAB / Simulink',
      'MPLAB X',
      'Bare-metal & RTOS',
      'PIC',
      'Interrupts, timers, DMA, PWM, ADC, GPIO',
      'UART, SPI, I2C, CAN, USB',
      'Sensor integration',
      'SIL / HIL / PIL testing',
    ],
  },
  {
    id: 'vps',
    label: 'Visual Positioning System',
    skills: ['Visual positioning / GPS-denied navigation', 'Computer vision', 'Image processing', 'NVIDIA Jetson', 'SIL / HIL / PIL testing'],
  },
  { id: 'ahrs', label: '7-state AHRS', skills: ['AHRS', 'KF / EKF / ESKF / MSCKF', 'State estimation', 'SIL / HIL / PIL testing'] },
  { id: 'llm', label: 'LLM-Guided UAV', skills: ['UAV development (PX4)', 'NVIDIA Jetson', 'UART, SPI, I2C, CAN, USB'] },
  {
    id: 'resilientnav',
    label: 'ResilientNav',
    skills: ['GNSS/INS', 'AHRS', 'KF / EKF / ESKF / MSCKF', 'Visual positioning / GPS-denied navigation', 'Computer vision', 'Modeling & simulation'],
  },
  { id: 'sumo', label: 'SUMO robot', skills: ['Computer vision', 'NVIDIA Jetson'] },
  { id: 'odc', label: 'Orange Digital Center', skills: ['Sensor integration'] },
]

// Exploded-view labels for the quadcopter model (public/models/quad.glb).
// `prefix` matches node names from sculpt/quad.sculta; `dir` is the explode
// direction in model space (x forward, y up, z right).
export const quadParts: readonly { prefix: string; label: string; dir: [number, number, number]; note: string }[] = [
  {
    prefix: 'prop_',
    label: 'Propellers',
    dir: [0, 1.6, 0],
    note: 'Four propellers, one on each motor. A quadcopter steers by changing the speed of each one.',
  },
  {
    prefix: 'motor_',
    label: 'Motors',
    dir: [0, 0.9, 0],
    note: 'One motor at the end of each arm, four in all.',
  },
  {
    prefix: 'arm_',
    label: 'Frame arms · red front, white rear',
    dir: [0, 0, 0],
    note: 'An F450-style frame. The front pair of arms is red and the rear pair white, as on the real drone.',
  },
  {
    prefix: 'gps_',
    label: 'GPS module on its mast',
    dir: [0, 1.4, 0],
    note: 'The drone\'s GPS, raised on a mast above the frame. A go-to-waypoint command needs a position to fly to.',
  },
  {
    prefix: 'flight_controller',
    label: 'PX4 flight controller',
    dir: [0, 0.9, 0],
    note: 'The autopilot that flies the aircraft. It takes the control functions from the Jetson Nano over UART: arm, disarm, take off, land and go to waypoint.',
  },
  {
    prefix: 'plate_',
    label: 'Centre plates',
    dir: [0, 0, 0],
    note: 'Two plates that join the arms and carry the electronics.',
  },
  {
    prefix: 'jetson_nano',
    label: 'NVIDIA Jetson Nano · UART link to PX4',
    dir: [0, -1.4, 0],
    note: 'The companion computer, the white box under the frame. It runs the fine-tuned language model, which turns a natural-language command into one of the five control functions and sends it to the PX4 over UART.',
  },
  {
    prefix: 'gear_',
    label: 'Landing gear',
    dir: [0, -1.1, 0],
    note: 'Tall legs that keep the box under the frame clear of the ground.',
  },
]

export type DemoLine = { command: string; action: string }

export type Project = {
  id: string
  feature?: 'hero' | 'sim'
  name: string
  kind?: string
  period?: { start: string; end: string | null }
  summary: string
  tagline?: string
  problem?: string
  parts?: readonly { name: string; text: string; tags?: readonly string[]; status?: string }[]
  hardware?: readonly string[]
  functions?: readonly string[]
  demo?: readonly DemoLine[]
  demoNote?: string
  result?: string | null
  photo?: Photo
  /** Caption of the project's 3D illustration (src/scenes/ProjectScene.tsx, by id). */
  scene?: { caption: string; hint: string }
  links: readonly Link[]
}

export const projects: readonly Project[] = [
  {
    id: 'resilientnav',
    feature: 'sim',
    name: 'ResilientNav',
    kind: 'Founder & lead developer · personal venture · ongoing',
    tagline: 'Navigation that keeps working when GPS does not.',
    summary:
      'A navigation SDK for UAV makers. It fuses GNSS, inertial sensors, cameras and maps into one position and attitude solution, and tells the autopilot how far to trust it, including while GNSS is jammed, spoofed or gone.',
    problem:
      'When satellite signals are jammed, spoofed or lost, a drone keeps flying on a position that silently drifts. ResilientNav is built to notice, to keep estimating from the other sensors, and to report honestly how good its answer is.',
    parts: [
      {
        name: 'ResilientNav-SDK',
        status: 'Coming soon',
        text: 'The estimators and the runtime, in one C++17 core with no heap allocation and a C API.',
        tags: [
          'GNSS/INS error-state filter',
          'Integrity monitoring',
          'AHRS',
          'Visual-inertial odometry (SLAM, MSCKF, optimization)',
          'Loop closure',
          'Visual positioning (VPS)',
          'Native protocol, MAVLink 2 and ROS 2',
        ],
      },
      {
        name: 'ResilientNav-SIM',
        status: 'Shown in the video',
        text: 'A simulator to fly it all before hardware exists: mission planning, an integrated open-source autopilot, multiple aircraft, sensor models and environments, configurable camera and sensor mounting, a sensor and calibration laboratory, and GNSS fault scenarios including signal loss and spoofing.',
        tags: [
          'Mission planner',
          'Fixed-wing and multirotor',
          'Real terrain (swisstopo)',
          'Generated cities, warehouses, offices',
          'Night, fog and rain',
          'Lidar and up to six cameras',
          'Sensor and calibration lab',
          'GNSS loss and spoofing',
        ],
      },
      {
        name: 'ResilientNav-CFG',
        status: 'Coming soon',
        text: 'A desktop configurator. It validates every setting, designs navigation strategies as state machines (which sensors to rely on, what counts as a failure, how to recover) and compiles them into the bundle the SDK runs. The SDK executes; the configurator never runs a competing runtime.',
      },
    ],
    links: [],
  },
  {
    id: 'llm-quad',
    feature: 'hero',
    name: 'LLM-Guided UAV Control',
    kind: 'Senior undergraduate design project, JUST',
    period: { start: '2024-03', end: '2025-02' },
    summary:
      'Fine-tuned an LLM to translate natural-language commands into UAV control functions, running on a Jetson Nano linked to a PX4 flight controller over UART.',
    hardware: ['Quadcopter', 'PX4 flight controller', 'NVIDIA Jetson Nano', 'UART link', 'GPS'],
    functions: ['Arm', 'Disarm', 'Take off', 'Land', 'Go to waypoint'],
    // The phrasing of these commands is illustrative; the five actions are the
    // functions the system supported. The original code is no longer available.
    demo: [
      { command: 'Get ready to fly.', action: 'ARM' },
      { command: 'Take off.', action: 'TAKEOFF' },
      { command: 'Fly to the first waypoint.', action: 'GOTO WAYPOINT 1' },
      { command: 'Come down and land.', action: 'LAND' },
      { command: 'Shut the motors off.', action: 'DISARM' },
    ],
    demoNote:
      'Illustrative phrasing. The model mapped commands like these to five flight functions: arm, disarm, take off, land and go to waypoint.',
    result: 'Validated autonomous mission execution on real hardware.',
    links: [],
  },
  {
    id: 'sumo',
    name: 'Computer Vision SUMO Robot',
    period: { start: '2023-04', end: '2023-07' },
    summary:
      'Autonomous SUMO robot with real-time object tracking on an NVIDIA Jetson Nano, in a 3D-printed chassis with two-axis camera motion.',
    result: 'Third Place, Best Design Award: Jordan National Sumo Contest.',
    scene: { caption: 'Modelled from photos of the robot, approximate', hint: 'Move the opponent: the camera tracks it' },
    photo: {
      src: 'photos/sumo-award',
      alt: 'Two team members in white contest T-shirts in front of an Al Hussein Technical University banner, one holding a small trophy and both holding a large cheque for the 3rd Place Design Award at the Sumo Contest 2023.',
      caption: '3rd Place Design Award, Sumo Contest 2023, at Al Hussein Technical University.',
      width: 960,
      height: 1200,
    },
    links: [],
  },
  {
    id: 'firefighting',
    name: 'Firefighting Multirotor',
    period: { start: '2022-04', end: '2023-04' },
    summary:
      'Funded drone project that deploys fire-extinguisher balls over a horizontal distance, so the operator can stay at a safe stand-off.',
    scene: { caption: 'Illustration, not the original aircraft', hint: 'Release, arc, impact' },
    links: [],
  },
  {
    id: 'firefighter',
    name: 'Firefighter Robot with a 6-DOF Arm',
    kind: 'Team JUST Fighters',
    period: { start: '2022-05', end: '2022-10' },
    summary:
      '3D-printed six-axis arm on a four-wheeled firefighter robot, driven by a wearable glove. An IMU and potentiometers read the hand, its tilt angles (α, β, γ) map to X, Y, Z, and a pair of nRF radio modules carries the movements to the robot.',
    result: '1st Place, Princess Sumaya University for Technology robotics competition.',
    scene: { caption: 'Robot modelled from its CAD drawing; glove illustrated', hint: 'Move across it: the glove leads, the robot follows' },
    links: [],
  },
]

// Section waypoints, in scroll order. The ids are the anchor targets.
export const waypoints = [
  { id: 'top', label: 'Origin' },
  { id: 'about', label: 'About' },
  { id: 'skills', label: 'Systems' },
  { id: 'experience', label: 'Log' },
  { id: 'projects', label: 'Projects' },
  { id: 'contact', label: 'Contact' },
] as const
