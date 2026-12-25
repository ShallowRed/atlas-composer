import type { Position, Ring } from '../../packages/preset-library/src/rewind.js'
import { geoContains, geoDistance } from 'd3-geo'

export const EARTH_RADIUS_KM = 6371

export const kilometers = (a: Position, b: Position) => geoDistance(a as [number, number], b as [number, number]) * EARTH_RADIUS_KM

export const holds = (polygon: Ring[], point: Position) => geoContains({ type: 'Polygon', coordinates: polygon }, point as [number, number])

export function polygonsOf(geometry: { type: string, coordinates: unknown }): Ring[][] {
  return geometry.type === 'MultiPolygon' ? geometry.coordinates as Ring[][] : [geometry.coordinates as Ring[]]
}

// The nearest point of an edge, in degrees scaled to the latitude of the point
export function nearestOnEdge(point: Position, from: Position, to: Position): Position {
  const scale = Math.cos(point[1]! * Math.PI / 180)
  const [dx, dy] = [(to[0]! - from[0]!) * scale, to[1]! - from[1]!]
  const along = ((point[0]! - from[0]!) * scale * dx + (point[1]! - from[1]!) * dy) / (dx * dx + dy * dy || 1)
  const share = Math.max(0, Math.min(1, along))
  return [from[0]! + share * (to[0]! - from[0]!), from[1]! + share * (to[1]! - from[1]!)]
}
