// Regenerate every Sculta asset: `npm run assets:sculpt`.
//
// For each script in this folder:
//   1. Sculta (build-time only; GPL-3.0, never shipped) evaluates it strictly
//      (watertight, manifold) and exports a multi-part .glb and a 3-view .svg.
//   2. The .svg is restyled to the site palette, its thousands of <line>s are
//      merged into one path per group, and the generic title is replaced.
//   3. The .glb is meshopt-compressed with gltf-transform. Named parts stay
//      separate nodes (no flatten or join): the exploded view needs them.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sculta = join(root, 'node_modules/sculta-3d/bin/sculta.mjs')
const gltf = join(root, 'node_modules/@gltf-transform/cli/bin/cli.js')

const MODELS = [
  // quad: only the blueprint comes from here. public/models/quad.glb is built by
  // tools/make_quad.py (F450 CAD frame + this script's avionics).
  { name: 'quad', title: 'LLM QUADCOPTER (APPROX. F450-CLASS MODEL)', drawingOnly: true },
  { name: 'imu', title: 'SECTION FORM: GIMBAL RINGS (ABSTRACT)' },
  { name: 'stack', title: 'SECTION FORM: SDK / SIM / CFG (ABSTRACT)' },
]

// Sculta's drawing colours -> site palette (see src/index.css).
const COLORS = {
  '#f8fafc': 'none', // sheet background: transparent, the page shows through
  '#ffffff': '#e9ebef', // title block
  '#0f172a': '#23262e', // ink
  '#1e293b': '#3e4144',
  '#334155': '#484959',
  '#475569': '#484959',
  '#cbd5e1': '#b4b8c4', // view dividers
  '#2563eb': '#8f223a', // dimensions: the signal red
  '#059669': '#504f3d', // "watertight" line: olive
}

const r1 = (v) => String(Math.round(Number(v) * 10) / 10)

function restyle(svg, title) {
  let out = svg
  for (const [from, to] of Object.entries(COLORS)) out = out.split(`"${from}"`).join(`"${to}"`)
  // One path per <g> of lines.
  out = out.replace(/<g([^>]*)>((?:<line [^>]*\/>)+)<\/g>/g, (_, attrs, lines) => {
    const d = [...lines.matchAll(/x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
      .map(([, a, b, c, e]) => `M${r1(a)} ${r1(b)}L${r1(c)} ${r1(e)}`)
      .join('')
    return `<g${attrs} fill="none"><path d="${d}"/></g>`
  })
  out = out.replace('PART: sculta_scene', `PART: ${title}`)
  // Readable when scaled down; the page sets the size.
  return out.replace(/ width="1200" height="900"/, '')
}

function kb(path) {
  return `${(statSync(path).size / 1024).toFixed(0)} KB`
}

mkdirSync(join(root, 'public/models'), { recursive: true })
mkdirSync(join(root, 'public/blueprints'), { recursive: true })
mkdirSync(join(root, 'tools/.cache'), { recursive: true })

for (const { name, title, drawingOnly } of MODELS) {
  const src = join(root, 'sculpt', `${name}.sculta`)
  const glb = drawingOnly
    ? join(root, 'tools/.cache', `${name}_sculta.glb`)
    : join(root, 'public/models', `${name}.glb`)
  const svg = join(root, 'public/blueprints', `${name}.svg`)
  execFileSync(process.execPath, [sculta, 'eval', '--strict', '--scene', '--out', glb, '--draw', svg, src], {
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  writeFileSync(svg, restyle(readFileSync(svg, 'utf8'), title))
  if (drawingOnly) {
    console.log(`${name}: ${kb(svg)} svg (model built by tools/make_quad.py)`)
    continue
  }
  execFileSync(
    process.execPath,
    [gltf, 'optimize', glb, glb, '--compress', 'meshopt', '--flatten', 'false', '--join', 'false',
      '--instance', 'false', '--simplify', 'false', '--palette', 'false', '--texture-compress', 'false'],
    { stdio: ['ignore', 'ignore', 'inherit'] },
  )
  console.log(`${name}: ${kb(glb)} glb, ${kb(svg)} svg`)
}
