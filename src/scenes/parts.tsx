// The two shapes most robot parts are made of.
import type * as THREE from 'three'

export type V3 = [number, number, number]

export const Box = ({ at, size, rot, m }: { at?: V3; size: V3; rot?: V3; m: THREE.Material }) => (
  <mesh position={at} rotation={rot} material={m}>
    <boxGeometry args={size} />
  </mesh>
)
/** A cylinder along x (axis="x"), y or z. */
export const Cyl = ({ at, r, h, axis = 'y', m, seg = 24 }: { at?: V3; r: number; h: number; axis?: 'x' | 'y' | 'z'; m: THREE.Material; seg?: number }) => (
  <mesh position={at} rotation={axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0]} material={m}>
    <cylinderGeometry args={[r, r, h, seg]} />
  </mesh>
)

/** An nRF radio module: a small black board, its can and crystal, and a whip antenna. */
export const NrfModule = ({ black, gold, steel }: { black: THREE.Material; gold: THREE.Material; steel: THREE.Material }) => (
  <group>
    <Box size={[0.16, 0.012, 0.085]} m={black} />
    <Box at={[-0.02, 0.013, 0]} size={[0.05, 0.014, 0.05]} m={steel} />
    <Box at={[-0.07, 0.012, 0]} size={[0.014, 0.012, 0.07]} m={gold} />
    <Cyl at={[0.07, 0.02, 0]} r={0.013} h={0.03} m={gold} seg={12} />
    <Cyl at={[0.07, 0.12, 0]} r={0.012} h={0.19} m={black} seg={14} />
  </group>
)
