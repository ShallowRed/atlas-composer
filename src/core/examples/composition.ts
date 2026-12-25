import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { ExampleSource } from './definitions'
import type { ProjectionFrame } from '@/core/frames'
import type { PresetId } from '@/types/branded'
import { boundsFromArray, inExtent, isPointInBounds } from '@atlas-composer/projection-core'
import { geoBounds, geoCentroid, geoContains, geoDistance } from 'd3-geo'
import { assignContoursToFrames, extentKey, invertOnGlobe } from '@/core/frames'
import { isZoneCode } from '@/core/zones'
import { createPresetId } from '@/types/branded'

type Point = [number, number]

// A place of examples/world-places.json: longitude, latitude, population, name, 1 for a capital, code of the country, as the iso of a territory
export type Place = [number, number, number, string, number, string]

export interface Earthquake {
  longitude: number
  latitude: number
  magnitude: number
  label: string
  time: number
}

// The contours of an atlas: one feature per territory code, with the ISO code of its country
export type TerritoryContours = GeoJSON.FeatureCollection<GeoJSON.Geometry, { id: string, code: string, iso: string }>
type TerritoryContour = TerritoryContours['features'][number]

export interface CompositionDemoInput {
  config: CompositeProjectionConfig
  territories: TerritoryContours
  places: Place[]
}

export interface CompositionMark {
  kind: 'place' | 'earthquake'
  label: string
  // Population of a place, magnitude of an earthquake
  value: number
  territory: string
  radius: number
  raw: Point
  composite: Point
}

export interface PointerLocation {
  longitude: number
  latitude: number
  territory: string | null
}

// Presets of the demo: dispersed countries, regional composites, shared frames and antimeridian crossings
export const COMPOSITION_PRESETS: PresetId[] = [
  createPresetId('japan-adjusted'),
  createPresetId('france-departments-equal'),
  createPresetId('portugal-adjusted'),
  createPresetId('norway-equal'),
  createPresetId('chile-adjusted'),
  createPresetId('ecuador-equal'),
  createPresetId('fiji-adjusted'),
  createPresetId('new-zealand-adjusted'),
  createPresetId('macaronesia-adjusted'),
  createPresetId('south-west-indian-ocean-adjusted'),
  createPresetId('europe-adjusted-west'),
]

export const COMPOSITION_SOURCES: ExampleSource[] = [
  { label: 'Natural Earth, Populated Places', url: 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/' },
  { label: 'USGS, Earthquake Hazards Program', url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php' },
]

export function interpolate([x0, y0]: Point, [x1, y1]: Point, progress: number): Point {
  return [x0 + (x1 - x0) * progress, y0 + (y1 - y0) * progress]
}

const geometryBoundsCache = new WeakMap<GeoJSON.Geometry, ReturnType<typeof boundsFromArray>>()

function contourContains(contour: GeoJSON.Feature<GeoJSON.Geometry>, point: Point): boolean {
  let bounds = geometryBoundsCache.get(contour.geometry)
  if (!bounds) {
    bounds = boundsFromArray(geoBounds(contour.geometry))
    geometryBoundsCache.set(contour.geometry, bounds)
  }
  return isPointInBounds(point[0], point[1], bounds) && geoContains(contour, point)
}

// The territory of the preset whose contour contains the point (named insets before zone countries); else bounds fallback (named insets before zones)
export function territoryOf(
  config: CompositeProjectionConfig,
  territories: TerritoryContour[],
  point: Point,
  frameByContour?: ReadonlyMap<string, string>,
): string | null {
  const assigned = frameByContour
    ? territories.flatMap((feature) => {
        const frameCode = frameByContour.get(feature.properties.code)
        return frameCode ? [{ feature, frameCode }] : []
      })
    : assignContoursToFrames(territories, config)

  const namedAssigned = assigned.filter(({ frameCode }) => !isZoneCode(frameCode))
  const zoneAssigned = assigned.filter(({ frameCode }) => isZoneCode(frameCode))

  const namedHit = namedAssigned.find(({ feature }) => contourContains(feature, point))
  if (namedHit) {
    return namedHit.feature.properties.code
  }

  const zoneHit = zoneAssigned.find(({ feature }) => contourContains(feature, point))
  if (zoneHit) {
    return zoneHit.feature.properties.code
  }

  const boundsByCode = new Map(config.territories.flatMap(({ code, bounds }) => (bounds ? [[code, bounds]] : [])))
  const nearestNamed = namedAssigned
    .filter(({ feature }) => {
      const territoryBounds = boundsByCode.get(feature.properties.code)
      return territoryBounds !== undefined && isPointInBounds(point[0], point[1], boundsFromArray(territoryBounds))
    })
    .map(({ feature }) => ({ code: feature.properties.code, distance: geoDistance(geoCentroid(feature), point) }))
    .sort((a, b) => a.distance - b.distance)[0]
  if (nearestNamed) {
    return nearestNamed.code
  }

  const matchingZone = config.territories.find(({ code, bounds }) =>
    isZoneCode(code) && bounds !== undefined && isPointInBounds(point[0], point[1], boundsFromArray(bounds)))
  return matchingZone?.code ?? null
}

// The longitude and latitude of a pixel in the topmost frame group containing it, and the territory contour under that point
export function locate(
  frames: ProjectionFrame[],
  territories: Array<GeoJSON.Feature<GeoJSON.Geometry, { code: string }>>,
  [x, y]: Point,
  frameByContour?: ReadonlyMap<string, string>,
): PointerLocation | null {
  const topFrame = [...frames].reverse().find(({ extent }) => inExtent(extent, [x, y]))
  const topPoint = topFrame && invertOnGlobe(topFrame.projection, [x, y])
  if (!topFrame || !topPoint) {
    return null
  }

  const topKey = extentKey(topFrame.extent)
  const sharedFrames = [...frames].reverse().filter(({ extent }) => extentKey(extent) === topKey)

  for (const frame of sharedFrames) {
    const point = frame === topFrame ? topPoint : invertOnGlobe(frame.projection, [x, y])
    if (!point) {
      continue
    }
    const candidates = isZoneCode(frame.code)
      ? (frameByContour ? territories.filter(({ properties }) => frameByContour.get(properties.code) === frame.code) : [])
      : territories.filter(({ properties }) => properties.code === frame.code)
    const hit = candidates.find(contour => contourContains(contour, point))
    if (hit) {
      return { longitude: point[0], latitude: point[1], territory: hit.properties.code }
    }
  }

  return { longitude: topPoint[0], latitude: topPoint[1], territory: null }
}
