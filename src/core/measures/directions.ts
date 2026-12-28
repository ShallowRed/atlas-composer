type Point = [number, number]

const RADIANS = Math.PI / 180
const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const

export type CompassPoint = typeof COMPASS[number]

export function compassPoint(degrees: number): CompassPoint {
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]!
}

// The direction in which the great circle leaves the first place toward the second, in degrees clockwise from the north
export function initialBearing([fromLon, fromLat]: Point, [toLon, toLat]: Point): number {
  const deltaLon = (toLon - fromLon) * RADIANS
  const [latA, latB] = [fromLat * RADIANS, toLat * RADIANS]
  const y = Math.sin(deltaLon) * Math.cos(latB)
  const x = Math.cos(latA) * Math.sin(latB) - Math.sin(latA) * Math.cos(latB) * Math.cos(deltaLon)
  return Math.atan2(y, x) / RADIANS
}
