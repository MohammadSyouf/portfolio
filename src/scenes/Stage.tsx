// The frame every 3D section scene sits in: it loads the scene near the viewport,
// drops it (and its WebGL context) when it is far away, stops rendering while it is
// off-screen, and shows `fallback` if WebGL is missing or the scene fails.
import { Suspense, useRef, type LazyExoticComponent, type ReactNode } from 'react'
import Fallback from '../components/Fallback'
import { useCapabilities, useInView } from '../lib/hooks'

export type SceneProps = {
  /** On screen: run the render loop. */
  active: boolean
  /** Reduced motion: draw one still frame. */
  still: boolean
  /** Phones and tablets: fewer pixels. */
  light: boolean
}

type Props<P extends object> = {
  scene: LazyExoticComponent<(p: SceneProps & P) => ReactNode>
  sceneProps: P
  className?: string
  fallback?: ReactNode
}

export default function Stage<P extends object>({ scene: Scene, sceneProps, className = '', fallback = null }: Props<P>) {
  const { motion, mobile, webgl } = useCapabilities()
  const box = useRef<HTMLDivElement>(null)
  const near = useInView(box, '500px 0px')
  const active = useInView(box)
  return (
    <div ref={box} className={className} aria-hidden="true">
      {webgl ? (
        near && (
          <Fallback fallback={fallback}>
            <Suspense fallback={null}>
              <Scene active={active} still={!motion} light={mobile} {...sceneProps} />
            </Suspense>
          </Fallback>
        )
      ) : (
        fallback
      )}
    </div>
  )
}
