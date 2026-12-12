// The WebGL hero: the photo as depth layers, revealed by a scan pass from a
// point cloud. Everything here is 2.5D (a single photo, a monocular depth
// estimate and cut-out layers), never a 3D reconstruction.
//
// Layers, back to front: plate (background with person and drone inpainted,
// depth-parallaxed; clouds drift inside the sky mask only), drone (rigid, hover
// bob), person (rigid; never displaced or distorted).
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { droneAway } from '../lib/droneAway'
import { heroUrls, layers } from './layers'

export type HeroSceneProps = {
  active: boolean // false when off-screen: the render loop stops
  onReady: () => void
  onProgress: (p: number) => void
  onSettled: () => void
  onLost: () => void
}

const PARALLAX = 0.011 // uv shift at full pointer deflection, per unit depth
const FOCUS = 0.45 // depth that stays still
const OVERSCAN = 0.978 // sample slightly inside the frame so shifts never hit the edge
// Monocular depth reads the small drone against the sky as almost as far as the
// sky. It hovers in the mid-ground, so it parallaxes no further back than this.
const DRONE_DEPTH = Math.max(layers.drone.depth, 0.32)
const GRID = { x: 180, y: 240 } // point-cloud resolution

const quadVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const quadFrag = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uPlate, uSkyPlate, uSky, uDepth, uPerson, uDrone;
  uniform vec2 uPointer;
  uniform float uTime, uReveal, uPersonDepth, uDroneDepth, uDroneOn;

  vec2 shift(float d) { return uPointer * (d - ${FOCUS.toFixed(3)}) * ${PARALLAX.toFixed(4)}; }

  void main() {
    vec2 base = 0.5 + (vUv - 0.5) * ${OVERSCAN.toFixed(3)};

    // Plate: per-pixel depth parallax.
    float d = texture2D(uDepth, base).r;
    vec2 uvP = base - shift(d);
    vec3 col = texture2D(uPlate, uvP).rgb;

    // Clouds drift slowly, inside the sky mask only.
    float sky = texture2D(uSky, uvP).r;
    if (sky > 0.002) {
      float drift = 0.018 * sin(uTime * 0.045);
      vec3 s = texture2D(uSkyPlate, uvP - vec2(drift, 0.0)).rgb;
      col = mix(col, s, sky);
    }

    // Drone: rigid layer with a gentle hover bob.
    float bob = 0.0035 * sin(uTime * 1.7) + 0.0012 * sin(uTime * 4.3);
    vec4 dr = texture2D(uDrone, base - shift(uDroneDepth) - vec2(0.0, bob));
    col = mix(col, dr.rgb, dr.a * uDroneOn);

    // Person: rigid layer, one offset for the whole cut-out.
    vec4 pe = texture2D(uPerson, base - shift(uPersonDepth));
    col = mix(col, pe.rgb, pe.a);

    // Scan pass: revealed left of uReveal, with a cool blueprint tint just
    // behind the scan line that fades into the true photo.
    float behind = uReveal - vUv.x;
    float alpha = smoothstep(0.0, 0.004, behind);
    float tint = 1.0 - smoothstep(0.0, 0.16, behind);
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(0.79, 0.83, 0.89) * (0.35 + lum * 0.8), tint * 0.55);
    float line = exp(-abs(behind) * 900.0);
    col = mix(col, vec3(0.98), line * 0.85);
    gl_FragColor = vec4(col, max(alpha, line * 0.9));
  }
`

const pointsVert = /* glsl */ `
  precision highp float;
  attribute vec2 aUv;
  attribute vec3 aRand;
  uniform sampler2D uColor, uDepth;
  uniform float uReveal, uIntro, uYaw, uSize;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = texture2D(uDepth, aUv).r;
    vec2 flat2 = aUv * 2.0 - 1.0;

    // Before the scan reaches it, a point sits in a loose cloud: extruded by
    // depth, turned by uYaw, with a perspective divide and a little jitter.
    vec3 p = vec3(flat2, (d - 0.5) * 1.1) + aRand * 0.025;
    float c = cos(uYaw), s = sin(uYaw);
    p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
    vec2 cloud = p.xy / (1.0 + p.z * 0.35) * 0.92;

    // Converge as the scan line approaches.
    float conv = smoothstep(uReveal + 0.22, uReveal - 0.01, aUv.x);
    gl_Position = vec4(mix(cloud, flat2, conv), 0.0, 1.0);

    gl_PointSize = uSize * mix(0.6 + d * 1.6 + aRand.x * 0.6, 1.0, conv);
    vec3 col = texture2D(uColor, aUv).rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vColor = mix(vec3(0.30, 0.32, 0.38) + lum * 0.55, col, conv);
    // Fade in at the start; fade out once the photo behind the scan shows.
    float gone = smoothstep(uReveal - 0.005, uReveal - 0.06, aUv.x);
    // Sparse at first (a third of the points), dense where the scan converges.
    float keep = step(aRand.x, mix(0.33, 1.0, conv));
    vAlpha = uIntro * (0.55 + 0.45 * conv) * (1.0 - gone) * keep;
  }
`

const pointsFrag = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = dot(q, q);
    if (r > 0.25) discard;
    gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.25, 0.12, r));
  }
`

const URLS = [
  heroUrls.plate,
  heroUrls.skyPlate,
  heroUrls.sky,
  heroUrls.depth,
  heroUrls.person,
  heroUrls.drone,
  heroUrls.photo,
  heroUrls.depthFull,
]

function Layers({ onReady, onProgress, onSettled, onLost }: Omit<HeroSceneProps, 'active'>) {
  const textures = useLoader(THREE.TextureLoader, URLS)
  const [plate, skyPlate, sky, depth, person, drone, photo, depthFull] = textures
  const gl = useThree((s) => s.gl)
  const size = useThree((s) => s.size)

  useEffect(() => {
    for (const t of textures) {
      t.colorSpace = THREE.NoColorSpace // sample the photo's sRGB values as-is
      t.anisotropy = 1
      t.needsUpdate = true
    }
    skyPlate.wrapS = THREE.MirroredRepeatWrapping
  }, [textures, skyPlate])

  const quadMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: quadVert,
        fragmentShader: quadFrag,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uPlate: { value: plate },
          uSkyPlate: { value: skyPlate },
          uSky: { value: sky },
          uDepth: { value: depth },
          uPerson: { value: person },
          uDrone: { value: drone },
          uPointer: { value: new THREE.Vector2() },
          uTime: { value: 0 },
          uReveal: { value: -0.3 },
          uPersonDepth: { value: layers.person.depth },
          uDroneDepth: { value: DRONE_DEPTH },
          uDroneOn: { value: 1 },
        },
      }),
    [plate, skyPlate, sky, depth, person, drone],
  )

  const pointsMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: pointsVert,
        fragmentShader: pointsFrag,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uColor: { value: photo },
          uDepth: { value: depthFull },
          uReveal: { value: -0.3 },
          uIntro: { value: 0 },
          uYaw: { value: 0.42 },
          uSize: { value: 2 },
        },
      }),
    [photo, depthFull],
  )

  const pointsGeo = useMemo(() => {
    const n = GRID.x * GRID.y
    const pos = new Float32Array(n * 3)
    const uv = new Float32Array(n * 2)
    const rand = new Float32Array(n * 3)
    let i = 0
    for (let y = 0; y < GRID.y; y++) {
      for (let x = 0; x < GRID.x; x++, i++) {
        uv[i * 2] = (x + 0.5) / GRID.x
        uv[i * 2 + 1] = (y + 0.5) / GRID.y
        rand[i * 3] = Math.random()
        rand[i * 3 + 1] = Math.random() * 2 - 1
        rand[i * 3 + 2] = Math.random() * 2 - 1
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2))
    g.setAttribute('aRand', new THREE.BufferAttribute(rand, 3))
    return g
  }, [])

  // Point size follows the canvas: about one grid cell, in device pixels.
  useEffect(() => {
    pointsMat.uniforms.uSize.value = Math.max(1.5, (size.width / GRID.x) * gl.getPixelRatio() * 1.15)
  }, [size.width, gl, pointsMat])

  // Pointer target, in -1..1 across the viewport.
  const target = useRef(new THREE.Vector2())
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      target.current.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1))
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  // The scan-in timeline.
  const done = useRef(false)
  useEffect(() => {
    onReady()
    const q = quadMat.uniforms
    const p = pointsMat.uniforms
    const state = { reveal: -0.3, intro: 0, yaw: 0.42 }
    const sync = () => {
      q.uReveal.value = state.reveal
      p.uReveal.value = state.reveal
      p.uIntro.value = state.intro
      p.uYaw.value = state.yaw
      onProgress(Math.min(1, Math.max(0, state.reveal)))
    }
    const tl = gsap.timeline({
      onUpdate: sync,
      onComplete: () => {
        done.current = true
        onSettled()
      },
    })
    tl.to(state, { intro: 1, duration: 0.8, ease: 'power2.out' }, 0)
      .to(state, { yaw: 0, duration: 3.0, ease: 'power2.inOut' }, 0)
      .to(state, { reveal: 1.3, duration: 2.6, ease: 'power1.inOut' }, 0.55)
    return () => {
      tl.kill()
    }
  }, [quadMat, pointsMat, onReady, onProgress, onSettled])

  // WebGL context loss: hand back to the CSS hero.
  useEffect(() => {
    const el = gl.domElement
    const lost = (e: Event) => {
      e.preventDefault()
      onLost()
    }
    el.addEventListener('webglcontextlost', lost)
    return () => el.removeEventListener('webglcontextlost', lost)
  }, [gl, onLost])

  // Dispose GPU resources on unmount.
  useEffect(
    () => () => {
      quadMat.dispose()
      pointsMat.dispose()
      pointsGeo.dispose()
      for (const t of textures) t.dispose()
      useLoader.clear(THREE.TextureLoader, URLS)
    },
    [quadMat, pointsMat, pointsGeo, textures],
  )

  const pointsRef = useRef<THREE.Points>(null)
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const u = quadMat.uniforms
    u.uTime.value = state.clock.elapsedTime
    u.uDroneOn.value = 1 - droneAway.v
    const ptr = u.uPointer.value as THREE.Vector2
    ptr.lerp(target.current, Math.min(1, dt * 2.5))
    if (pointsRef.current) pointsRef.current.visible = !done.current
  })

  return (
    <>
      <mesh material={quadMat} frustumCulled={false}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      <points ref={pointsRef} geometry={pointsGeo} material={pointsMat} frustumCulled={false} renderOrder={1} />
    </>
  )
}

export default function HeroScene({ active, ...rest }: HeroSceneProps) {
  return (
    <Canvas
      className="!absolute inset-0"
      dpr={[1, 2]}
      flat
      frameloop={active ? 'always' : 'never'}
      gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <Layers {...rest} />
    </Canvas>
  )
}
