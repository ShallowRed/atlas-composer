import type { AreaGeometry, Position, Ring, TerritoryFeature } from '@atlas-composer/preset-library'
import { hasArea } from '@atlas-composer/preset-library'
import { geoArea } from 'd3-geo'

/** A territory as the command writes it: the identifier of the built territory stays in `properties.id`, since a tile tool reads a number in an `id` member */
export interface GeoJsonTerritory {
  type: 'Feature'
  properties: TerritoryFeature['properties']
  geometry: AreaGeometry
}

export interface GeoJsonTerritories<Territory extends GeoJsonTerritory = GeoJsonTerritory> {
  type: 'FeatureCollection'
  features: Territory[]
}

const DECIMALS = 1e6

export function mapRings(geometry: AreaGeometry, convert: (ring: Ring) => Ring): AreaGeometry {
  return geometry.type === 'Polygon'
    ? { type: 'Polygon', coordinates: geometry.coordinates.map(convert) }
    : { type: 'MultiPolygon', coordinates: geometry.coordinates.map(polygon => polygon.map(convert)) }
}

export function mapPositions(geometry: AreaGeometry, convert: (position: Position) => Position): AreaGeometry {
  return mapRings(geometry, ring => ring.map(convert))
}

/** Rounds longitudes and latitudes to six decimals, about ten centimeters, as RFC 7946, section 11.2, describes */
export function roundPositions(geometry: AreaGeometry): AreaGeometry {
  return mapPositions(geometry, position => position.map(value => Math.round(value * DECIMALS) / DECIMALS))
}

/** The polygons that a function keeps, each with the holes that it keeps. Null when nothing is left */
function filterPolygons(geometry: AreaGeometry, filter: (polygon: Ring[]) => Ring[] | null): AreaGeometry | null {
  if (geometry.type === 'Polygon') {
    const polygon = filter(geometry.coordinates)
    return polygon && { type: 'Polygon', coordinates: polygon }
  }
  const polygons = geometry.coordinates.map(filter).filter(polygon => polygon !== null)
  return polygons.length > 0 ? { type: 'MultiPolygon', coordinates: polygons } : null
}

/** Removes the rings without area, with the holes of an exterior ring, such as the hole of the Vatican in Italy at 10m */
export function withoutFlatRings(geometry: AreaGeometry): AreaGeometry | null {
  return filterPolygons(geometry, ([exterior, ...holes]) =>
    hasArea([exterior!]) ? [exterior!, ...holes.filter(hole => hasArea([hole]))] : null)
}

/**
 * Removes the holes that turn a polygon into the rest of the globe for d3-geo. geoProject gives a hole to the first
 * polygon around its first vertex, or makes a polygon of it: at 10m an islet of the Tuamotu receives the lagoon that it
 * fills, a little larger than itself
 */
export function withoutStrayHoles(geometry: AreaGeometry): AreaGeometry | null {
  // In steradians: no territory covers half of the globe
  const isInverted = (coordinates: Ring[]) => geoArea({ type: 'Polygon', coordinates }) > 2 * Math.PI
  return filterPolygons(geometry, ([exterior, ...holes]) =>
    isInverted([exterior!]) ? null : [exterior!, ...holes.filter(hole => !isInverted([exterior!, hole]))])
}
