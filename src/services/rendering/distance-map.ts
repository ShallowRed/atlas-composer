import type { TerritoryMeasure } from '@/core/measures'
import { geoAzimuthalEquidistant, geoPath } from 'd3-geo'
import { distanceKm, EARTH_RADIUS_KM } from '@/core/measures'

type Point = [number, number]
type Anchor = 'start' | 'end'

export interface DistanceMap {
  side: number
  radius: number
  landPath: string
  rings: { radius: number, km: number }[]
  project: (place: Point) => Point
}

export interface DistancePlace {
  code: string
  text: string
  x: number
  y: number
  labelX: number
  labelY: number
  labelAnchor: Anchor
  // No free place for its label, which shows only when the territory is chosen
  isCrowded: boolean
}

interface LabelBox { left: number, right: number, top: number, bottom: number }

const HALF_EARTH_KM = Math.PI * EARTH_RADIUS_KM
const QUARTER_TURN_KM = HALF_EARTH_KM / 2
const MARGIN = 1.15
const RING_STEPS_KM = [5000, 2000, 1000, 500, 200, 100, 50]
const MIN_RINGS = 3
// The labels of the places nearer than this go together, one under the other
const NEAR_PLACES = 20
const DOT_RADIUS = 5
const LINE_HEIGHT = 14
const BASELINE = LINE_HEIGHT * 0.75
const CHAR_WIDTH = 6.7
const EDGE_GAP = 4
const LABEL_GAP = 9
const RING_LABEL_WIDTH = 56
// From beside the places to farther above and below them
const LABEL_SHIFTS = Array.from({ length: 13 }, (_, index) => (index % 2 === 0 ? 1 : -1) * Math.ceil(index / 2) * 7)

// The map stops past the farthest territory that the map of the atlas draws, or covers the whole Earth when this territory is past a quarter turn
export function distanceMapReachKm(reference: TerritoryMeasure, territories: readonly TerritoryMeasure[]): number {
  const farthest = Math.max(0, ...territories
    .filter(({ frames }) => frames.length > 0)
    .map(({ centroid }) => distanceKm(reference.centroid, centroid)))
  return farthest > 0 && farthest <= QUARTER_TURN_KM ? farthest * MARGIN : HALF_EARTH_KM
}

// The world around a place, where every distance and every direction from this place is exact
export function renderDistanceMap(world: GeoJSON.FeatureCollection, from: Point, reachKm: number, side: number): DistanceMap {
  const middle = side / 2
  const radius = middle - 2
  const angle = reachKm / EARTH_RADIUS_KM
  const projection = geoAzimuthalEquidistant()
    .rotate([-from[0], -from[1]])
    .scale(radius / angle)
    .translate([middle, middle])
    .clipAngle(angle * 180 / Math.PI - 1e-3)
    .precision(0.3)

  const step = RING_STEPS_KM.find(km => reachKm / km >= MIN_RINGS) ?? RING_STEPS_KM.at(-1)!
  const rings = Array.from({ length: Math.floor(reachKm / step) }, (_, index) => {
    const km = (index + 1) * step
    return { km, radius: radius * km / reachKm }
  })

  return {
    side,
    radius,
    landPath: geoPath(projection).digits(1)(world) ?? '',
    rings,
    project: place => projection(place) ?? [middle, middle],
  }
}

function overlap(a: LabelBox, b: LabelBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

function gapBetween({ left, right, top, bottom }: LabelBox, { x, y }: DistancePlace): number {
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom))
}

// A chosen territory shows its name even where no place is free: on the side that holds it, or else above or below its point
function placeCrowdedLabel(place: DistancePlace, side: number, anchors: readonly Anchor[]): void {
  const width = place.text.length * CHAR_WIDTH
  const anchor = anchors.find(candidate => candidate === 'start'
    ? place.x + LABEL_GAP + width <= side - EDGE_GAP
    : place.x - LABEL_GAP - width >= EDGE_GAP)
  const above = place.y - LABEL_GAP
  const below = place.y + LABEL_GAP + BASELINE
  place.isCrowded = true
  place.labelAnchor = anchor ?? 'start'
  place.labelX = anchor
    ? place.x + (anchor === 'start' ? LABEL_GAP : -LABEL_GAP)
    : Math.max(EDGE_GAP, Math.min(place.x - width / 2, side - EDGE_GAP - width))
  place.labelY = anchor ? place.y - LINE_HEIGHT / 2 + BASELINE : above >= LINE_HEIGHT ? above : below
}

function placeLabels(near: DistancePlace[], places: readonly DistancePlace[], side: number, taken: LabelBox[]): void {
  const others = places.filter(place => !near.includes(place))
  const xs = near.map(({ x }) => x)
  const middleY = near.reduce((sum, { y }) => sum + y, 0) / near.length
  const width = Math.max(...near.map(({ text }) => text.length)) * CHAR_WIDTH
  const height = near.length * LINE_HEIGHT
  // First on the side away from the center
  const anchors: Anchor[] = near[0]!.x >= side / 2 ? ['start', 'end'] : ['end', 'start']
  const free = LABEL_SHIFTS
    .flatMap(shift => anchors.map((anchor) => {
      const left = anchor === 'start' ? Math.max(...xs) + LABEL_GAP : Math.min(...xs) - LABEL_GAP - width
      const top = middleY + shift - height / 2
      return { anchor, box: { left, right: left + width, top, bottom: top + height } }
    }))
    .filter(({ box }) => box.left >= EDGE_GAP && box.right <= side - EDGE_GAP && box.top >= 0 && box.bottom <= side)
    .filter(({ box }) => !taken.some(other => overlap(other, box)))
    // Beside the point of another territory, a label would name that one
    .find(({ box }) => {
      const ownGap = Math.min(...near.map(place => gapBetween(box, place)))
      return others.every(place => gapBetween(box, place) > ownGap)
    })

  if (!free) {
    near.forEach(place => placeCrowdedLabel(place, side, anchors))
    return
  }
  taken.push(free.box)
  const topFirst = [...near].sort((a, b) => a.y - b.y)
  topFirst.forEach((place, index) => {
    place.labelAnchor = free.anchor
    place.labelX = free.anchor === 'start' ? free.box.left : free.box.right
    place.labelY = free.box.top + index * LINE_HEIGHT + BASELINE
  })
}

// Each territory at its own place, the center of the map first
export function placeTerritories(
  { side, radius, rings, project }: Pick<DistanceMap, 'side' | 'radius' | 'rings' | 'project'>,
  territories: readonly { code: string, centroid: Point, text: string }[],
): DistancePlace[] {
  const middle = side / 2
  const places = territories
    .map(({ code, centroid, text }): DistancePlace => {
      const [x, y] = project(centroid)
      return { code, text, x, y, labelX: x, labelY: y, labelAnchor: 'start', isCrowded: false }
    })
    .filter(({ x, y }) => Math.hypot(x - middle, y - middle) <= radius)

  const groups: DistancePlace[][] = []
  for (const place of places) {
    const near = groups.find(([first]) => Math.hypot(first!.x - place.x, first!.y - place.y) < NEAR_PLACES)
    if (near) {
      near.push(place)
    }
    else {
      groups.push([place])
    }
  }

  const taken: LabelBox[] = [
    ...places.map(({ x, y }) => ({ left: x - DOT_RADIUS, right: x + DOT_RADIUS, top: y - DOT_RADIUS, bottom: y + DOT_RADIUS })),
    ...rings.map(ring => ({ left: middle - RING_LABEL_WIDTH / 2, right: middle + RING_LABEL_WIDTH / 2, top: middle + ring.radius - LINE_HEIGHT, bottom: middle + ring.radius })),
  ]
  const [center, ...others] = groups
  for (const near of [...center ? [center] : [], ...others.sort((a, b) => b.length - a.length)]) {
    placeLabels(near, places, side, taken)
  }
  return places
}
