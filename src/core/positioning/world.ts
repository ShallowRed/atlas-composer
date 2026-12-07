import type { GeoProjection } from 'd3-geo'
import type { PositioningParameters } from './types'

import { geoRotation, geoStream } from 'd3-geo'
import { isConicProjection } from '@/types/d3-geo-extended'
import { getTargetRotate } from './rules'

export type MapData = GeoJSON.FeatureCollection | GeoJSON.Feature | { type: 'Sphere' }

// Latitude of the edge of a conformal conic on the side of its cone
const CONE_SIDE_LATITUDE = 85

// Range of the latitude of its other edge, which follows the territories
const FAR_SIDE_LATITUDES = [30, 60] as const

// Degrees that the other edge loses for each degree of the mean parallel: with opposite parallels, the projection is a Mercator, whose edges are at the same latitude
const FAR_SIDE_SLOPE = 4

// On the map of the world, a conic leaves out the target latitude, which would lay its cone on other latitudes than its parallels
export function worldPositioning(projection: GeoProjection, positioning: PositioningParameters): PositioningParameters {
  if (!isConicProjection(projection) || !(positioning.rotate || positioning.center)) {
    return positioning
  }
  const [longitude, , gamma] = getTargetRotate(positioning)
  return { ...positioning, center: undefined, rotate: [longitude, 0, gamma] }
}

// The latitude of the farthest point of the data south of the equator, or north of it, on the globe turned by a rotation
function farthestLatitude(data: MapData, rotation: (point: [number, number]) => [number, number], side: 1 | -1): number {
  let farthest = 0
  const ignore = () => {}
  geoStream(data, {
    point: (longitude, latitude) => {
      farthest = Math.max(farthest, side * rotation([longitude, latitude])[1])
    },
    sphere: () => {
      farthest = 90
    },
    lineStart: ignore,
    lineEnd: ignore,
    polygonStart: ignore,
    polygonEnd: ignore,
  })
  return farthest
}

// The band of latitudes of the map of the world in a conformal conic, which sends a pole to infinity: the points of its two edges
export function conformalWorld(projection: GeoProjection, [parallel1, parallel2]: [number, number], data: MapData): GeoJSON.MultiPoint {
  const rotation = geoRotation(projection.rotate())
  const mean = (parallel1 + parallel2) / 2
  const coneSide = mean < 0 ? -1 : 1
  const [nearest, farthest] = FAR_SIDE_LATITUDES
  const territories = Math.min(farthest, farthestLatitude(data, rotation, coneSide === 1 ? -1 : 1))
  const farSide = Math.max(nearest, territories, CONE_SIDE_LATITUDE - FAR_SIDE_SLOPE * Math.abs(mean))
  // The projection cuts the globe at the meridian 180
  const longitudes = Array.from({ length: 73 }, (_, index) => Math.max(-179.999, Math.min(179.999, index * 5 - 180)))
  return {
    type: 'MultiPoint',
    coordinates: [coneSide * CONE_SIDE_LATITUDE, -coneSide * farSide].flatMap(latitude => longitudes.map(longitude => rotation.invert([longitude, latitude]))),
  }
}
