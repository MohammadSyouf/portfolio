// How far the hero's own drone has "left" the photo (0 = in place, 1 = gone):
// the companion drone takes over from it and flies down the page. The CSS hero
// reads the --drone-away variable, the WebGL hero reads the number.
export const droneAway = { v: 0 }

export function setDroneAway(v: number): void {
  if (v === droneAway.v) return
  droneAway.v = v
  document.documentElement.style.setProperty('--drone-away', String(v))
}
