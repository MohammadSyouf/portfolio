// Build the quadcopter's avionics from the Sculta script: `npm run assets:sculpt`.
//
// Sculta (build-time only; GPL-3.0, never shipped) evaluates quad.sculta strictly
// (watertight, manifold) and exports a multi-part .glb into tools/.cache. From there
// tools/make_quad.py joins the avionics to the F450 CAD frame and writes
// public/models/quad.glb, the model the page shows.
import { execFileSync } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sculta = join(root, 'node_modules/sculta-3d/bin/sculta.mjs')
const out = join(root, 'tools/.cache/quad_sculta.glb')

mkdirSync(dirname(out), { recursive: true })
execFileSync(process.execPath, [sculta, 'eval', '--strict', '--scene', '--out', out, join(root, 'sculpt/quad.sculta')], {
  stdio: ['ignore', 'ignore', 'inherit'],
})
console.log(`quad: ${(statSync(out).size / 1024).toFixed(0)} KB glb (next: tools/make_quad.py)`)
