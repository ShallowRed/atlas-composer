import type { GeoStreamWrapper } from 'd3-geo'
import type { FrameGroup } from '@/core/frames'
import { geoArea, geoDistance, geoPath } from 'd3-geo'

type Point = [number, number]

export const EARTH_RADIUS_KM = 6371.0088

// A frame that draws a territory, with the drawn length of a kilometer
export interface MeasuredFrame {
  code: string
  pixelsPerKm: number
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
  referenceCode: string | undefined
  territories: TerritoryMeasure[]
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

export function distanceKm(from: Point, to: Point): number {
  return geoDistance(from, to) * EARTH_RADIUS_KM
}
