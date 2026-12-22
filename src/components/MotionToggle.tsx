// Lets a visitor whose system asks for reduced motion opt in to the animated
// version, or opt back out. Shown only when the system setting is on, or when
// they already chose; with `always` (the footer) everyone gets the switch. The choice is kept in this browser (localStorage).
import { motionChoice, prefersReducedMotion, setMotionChoice, systemReducesMotion } from '../lib/env'

export default function MotionToggle({ className = '', always, dark }: { className?: string; always?: boolean; dark?: boolean }) {
  const system = systemReducesMotion()
  const choice = motionChoice()
  if (!always && !system && !choice) return null
  const reduced = prefersReducedMotion()

  const flip = () => {
    // Back to the system setting when the choice matches it.
    const next = reduced ? 'on' : 'off'
    setMotionChoice(next === (system ? 'off' : 'on') ? null : next)
    window.location.reload()
  }

  return (
    <button
      type="button"
      onClick={flip}
      className={`readout text-left underline decoration-storm-400 underline-offset-4 ${dark ? 'text-storm-400 hover:text-cloud-50' : 'text-ink hover:decoration-signal'} ${className}`}
    >
      {reduced ? (system ? 'Animations are off (your system setting). Turn them on' : 'Animations are off. Turn them on') : 'Animations are on. Turn them off'}
    </button>
  )
}
