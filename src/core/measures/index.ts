import type { GeoStreamWrapper } from 'd3-geo'
import type { Extent, FrameGroup } from '@/core/frames'
import { geoArea, geoDistance, geoPath } from 'd3-geo'

type Point = [number, number]

export const EARTH_RADIUS_KM = 6371.0088

// A frame that draws a territory: the drawn length of a kilometer, and the place of the territory in the frame
export interface MeasuredFrame {
  code: string
  pixelsPerKm: number
  anchor: Point
  // The indices of the polygons that an inset enlarges, when it leaves out some of them
  part?: number[]
}

export interface TerritoryMeasure {
  code: string
  // Several codes when the atlas holds the same outline several times, to draw it in several frames
  codes: string[]
  areaKm2: number
  centroid: Point
  // The part of its area inside its frames, from 0 to 1
  shownShare: number
  // Largest scale first, empty for a territory that the map leaves out
  frames: MeasuredFrame[]
}

export interface MapMeasures {
  width: number
  height: number
  referenceCode: string | undefined
  territories: TerritoryMeasure[]
  // The territories drawn together in one frame, such as the countries of a zone, each with its path on the map
  gathered: { code: string, frameCode: string, path: string }[]
}

// The outline of a territory on an equal-area projection centered on it, one unit per kilometer from its centroid
export interface TerritoryOutline {
  path: string
  extent: Extent
}

export type Presence = 'shown' | 'partial' | 'missing'

const WHOLE_SHARE = 0.99
const EMPTY_SHARE = 0.005

export function presenceOf(shownShare: number): Presence {
  return shownShare >= WHOLE_SHARE ? 'shown' : shownShare > EMPTY_SHARE ? 'partial' : 'missing'
}

// Drawn area per area on the sphere (px²/sr), null for an empty geometry or a projection that draws none of it
export function drawnDensity(feature: GeoJSON.Feature, projection: GeoStreamWrapper): number | null {
  const density = geoPath(projection).area(feature) / geoArea(feature)
  return Number.isFinite(density) && density > 0 ? density : null
}

// The largest territory of the largest frame, which names the scales of a map
export function mainTerritoryCode(
  assigned: readonly { feature: GeoJSON.Feature<GeoJSON.Geometry, { code: string }>, frameCode: string }[],
  [largestFrame]: readonly Pick<FrameGroup, 'codes'>[],
): string | undefined {
  const [main] = assigned
    .filter(({ frameCode }) => largestFrame?.codes.includes(frameCode))
    .map(({ feature }) => ({ code: feature.properties.code, area: geoArea(feature) }))
    .sort((a, b) => b.area - a.area)
  return main?.code
}

// The scales of a territory in its frames relative to the reference, whose largest scale is 1
export function scalesOf(territory: TerritoryMeasure, reference: TerritoryMeasure | undefined): number[] {
  const unit = reference?.frames[0]?.pixelsPerKm
  return unit ? territory.frames.map(({ pixelsPerKm }) => pixelsPerKm / unit) : []
}

// The territory whose largest scale is the farthest from the one of the reference
export function mostRescaled(territories: readonly TerritoryMeasure[], reference: TerritoryMeasure | undefined): TerritoryMeasure | undefined {
  const distortion = (territory: TerritoryMeasure) => Math.abs(Math.log(scalesOf(territory, reference)[0] ?? 1))
  const [first] = territories
    .filter(({ code }) => code !== reference?.code)
    .sort((a, b) => distortion(b) - distortion(a))
  return first ?? reference
}

export function distanceKm(from: Point, to: Point): number {
  return geoDistance(from, to) * EARTH_RADIUS_KM
}
