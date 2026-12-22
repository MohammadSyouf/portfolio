// The pointer as the 3D section scenes read it, and the easing they follow it with.
import { useThree } from '@react-three/fiber'
import { useEffect, useRef, type RefObject } from 'react'
import * as THREE from 'three'

export type Pointer = { x: number; y: number; on: boolean }

/** The mouse relative to the canvas, -1..1 on each axis; `on` while it is over it (or near). */
export function usePointer(reach = 1): RefObject<Pointer> {
  const gl = useThree((s) => s.gl)
  const ref = useRef<Pointer>({ x: 0, y: 0, on: false })
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect()
      const x = ((e.clientX - r.left) / r.width) * 2 - 1
      const y = -(((e.clientY - r.top) / r.height) * 2 - 1)
      ref.current = { x, y, on: Math.abs(x) <= reach && Math.abs(y) <= reach }
    }
    const leave = (e: PointerEvent) => {
      // A finger lifted, or the mouse left the window.
      if (e.pointerType !== 'mouse' || e.type === 'pointerleave') ref.current.on = false
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', move, { passive: true })
    window.addEventListener('pointerup', leave)
    window.addEventListener('pointercancel', leave)
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', move)
      window.removeEventListener('pointerup', leave)
      window.removeEventListener('pointercancel', leave)
      document.documentElement.removeEventListener('pointerleave', leave)
    }
  }, [gl, reach])
  return ref
}

/** Frame-rate independent easing toward a target. */
export const damp = THREE.MathUtils.damp
