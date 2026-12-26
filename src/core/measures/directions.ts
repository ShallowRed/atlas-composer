import type { TerritoryMeasure } from './index'
import { presenceOf, scalesOf } from './index'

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

// The direction from the first point of the canvas toward the second, in degrees clockwise from the top
export function canvasBearing([fromX, fromY]: Point, [toX, toY]: Point): number {
  return Math.atan2(toX - fromX, fromY - toY) / RADIANS
}

// The places of two territories on the map: in a frame that draws both, otherwise each in its frame of largest scale
export function drawnPlaces(from: TerritoryMeasure, to: TerritoryMeasure): [Point, Point] | null {
  const shared = from.frames.flatMap(frame => to.frames.filter(({ code }) => code === frame.code).map(other => [frame, other] as const))
  const [first, second] = shared[0] ?? [from.frames[0], to.frames[0]]
  return first && second ? [first.anchor, second.anchor] : null
}

export interface InvertedPair {
  larger: TerritoryMeasure
  smaller: TerritoryMeasure
  // How many times larger the first one is on the ground, and the second one on the map
  onGround: number
  onMap: number
}

const MIN_INVERSION = 1.5

// Two whole territories drawn once each, the larger of which is the smaller on the map, with the strongest contrast
export function invertedPair(territories: readonly TerritoryMeasure[], reference: TerritoryMeasure): InvertedPair | null {
  const drawn = territories
    .filter(({ frames, shownShare }) => frames.length === 1 && presenceOf(shownShare) === 'shown')
    .map(territory => ({ territory, area: territory.areaKm2, drawnArea: territory.areaKm2 * scalesOf(territory, reference)[0]! ** 2 }))
  let best: InvertedPair | null = null
  for (const a of drawn) {
    for (const b of drawn) {
      const pair = { larger: a.territory, smaller: b.territory, onGround: a.area / b.area, onMap: b.drawnArea / a.drawnArea }
      if (Math.min(pair.onGround, pair.onMap) >= MIN_INVERSION && (!best || Math.min(pair.onGround, pair.onMap) > Math.min(best.onGround, best.onMap))) {
        best = pair
      }
    }
  }
  return best
}
