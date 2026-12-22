// How far the hero's own drone has "left" the photo (0 = in place, 1 = gone):
// the companion drone takes over from it and flies down the page. The CSS hero
// reads the --drone-away variable, the WebGL hero reads the number.
export const droneAway = { v: 0 }

export function setDroneAway(v: number): void {
  if (v === droneAway.v) return
  droneAway.v = v
  document.documentElement.style.setProperty('--drone-away', String(v))
}

// Where the companion drone is on screen, for the lidar effect that is drawn from it
// (src/components/DroneLidar.tsx). `docked` is 0 on the hero loop and 1 on the rail.
export const dronePos = { x: 0, y: 0, w: 0, op: 0, docked: 0, desk: true }

export function setDronePos(x: number, y: number, w: number, op: number, docked: number, desk: boolean): void {
  dronePos.x = x
  dronePos.y = y
  dronePos.w = w
  dronePos.op = op
  dronePos.docked = docked
  dronePos.desk = desk
}

// How far the camera has travelled into the hero photo (0 = the photo as taken, 1 = through),
// and how far the pointer has shifted the person on screen, in px, for whatever sits on him.
// `len` is the scroll distance it takes (0 when the hero is not pinned). `gx`, `gy` and `g`
// are where the drone should lead, in viewport px, and how much it should (0..1). `skyline`
// is the horizon in px: on the way in the drone stays under it and the aircraft over it, so
// the two never cross.
export const heroDive = { v: 0, dx: 0, dy: 0, len: 0, gx: 0, gy: 0, g: 0, skyline: 0 }
