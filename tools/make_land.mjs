// Writes src/generated/land.json: which points of a Fibonacci sphere fall on land.
// The contact globe draws only those points. Land outlines: Natural Earth 110m
// (public domain), through the world-atlas package.
//
//   npm i --no-save world-atlas topojson-client d3-geo
//   node tools/make_land.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

// Packages are looked up from the folder the script is run in.
const require = createRequire(join(process.cwd(), 'package.json'))
const { feature } = require('topojson-client')
const { geoContains } = await import(require.resolve('d3-geo'))
const topo = JSON.parse(readFileSync(require.resolve('world-atlas/land-110m.json'), 'utf8'))
const land = feature(topo, topo.objects.land)

const COUNT = 16000
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const bits = new Uint8Array(Math.ceil(COUNT / 8))
let on = 0
for (let i = 0; i < COUNT; i++) {
  const y = 1 - (2 * (i + 0.5)) / COUNT
  const lat = (Math.asin(y) * 180) / Math.PI
  const lon = ((((i * GOLDEN * 180) / Math.PI + 180) % 360) + 360) % 360 - 180
  if (lat > -60 && geoContains(land, [lon, lat])) {
    bits[i >> 3] |= 1 << (i & 7)
    on++
  }
}
const out = new URL('../src/generated/land.json', import.meta.url)
writeFileSync(out, JSON.stringify({ count: COUNT, bits: Buffer.from(bits).toString('base64') }) + '\n')
console.log(`${on} of ${COUNT} points on land`)
