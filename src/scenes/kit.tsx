// Shared parts of the 3D section scenes: the canvas settings, the studio light
// and the ground shadow.
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { SceneProps } from './Stage'

type ViewProps = SceneProps & {
  fov?: number
  position: [number, number, number]
  shadows?: boolean
  children: ReactNode
}

/** A still scene is drawn a few times, so parts that read each other's position have settled. */
function Settle() {
  const left = useRef(4)
  useFrame(({ invalidate }) => {
    if (left.current-- > 0) invalidate()
  })
  return null
}

export function View({ active, still, light, fov = 30, position, shadows = false, children }: ViewProps) {
  return (
    <Canvas
      className="!absolute inset-0"
      style={{ pointerEvents: 'none' }}
      // The layout size, not the box on screen: sections tilt in, and a tilted box measures short.
      resize={{ offsetSize: true }}
      dpr={[1, light ? 1.5 : 1.75]}
      shadows={shadows && 'percentage'}
      frameloop={still ? 'demand' : active ? 'always' : 'never'}
      camera={{ fov, near: 0.05, far: 80, position }}
      gl={{ alpha: true, antialias: true, toneMapping: THREE.NeutralToneMapping }}
    >
      {still && <Settle />}
      {children}
    </Canvas>
  )
}

/** Soft reflections from a generated room (no network request), and a sun. */
export function Studio({ intensity = 0.55, sun = true }: { intensity?: number; sun?: boolean }) {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const target = pmrem.fromScene(new RoomEnvironment(), 0.04)
    // oxlint-disable-next-line react/immutability -- three.js scene state is set imperatively
    scene.environment = target.texture
    scene.environmentIntensity = intensity
    invalidate()
    return () => {
      scene.environment = null
      target.dispose()
      pmrem.dispose()
    }
  }, [gl, scene, intensity, invalidate])
  return (
    <>
      {sun && <directionalLight position={[3, 6, 4]} intensity={2.1} color="#fff6ea" />}
      <directionalLight position={[-4, 2, -3]} intensity={0.8} color="#c9d3e2" />
    </>
  )
}

/** A soft round shadow on the ground under a model. */
export function GroundShadow({ size = 2, opacity = 0.35, y = 0 }: { size?: number; opacity?: number; y?: number }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={y} renderOrder={-1}>
      <planeGeometry args={[size, size]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={{ uO: { value: opacity } }}
        vertexShader="varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }"
        fragmentShader="varying vec2 vUv; uniform float uO; void main(){ float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.10, 0.11, 0.15, uO * pow(max(0.0, 1.0 - d), 1.8)); }"
      />
    </mesh>
  )
}
