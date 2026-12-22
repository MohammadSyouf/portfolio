// Geometry helpers for the robots built in code.
import * as THREE from 'three'

/** Extrudes a side profile, given as [z, y] points, across x (centred). */
export function side(points: [number, number][], width: number, bevel = 0): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)))
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 })
  g.translate(0, 0, -(width - bevel * 2) / 2)
  g.rotateY(-Math.PI / 2) // shape x -> z, depth -> -x
  return g
}
