import type { AreaGeometry, MultiPolygonGeometry, PolygonGeometry, Position, Ring, TerritoryFeature } from '@atlas-composer/preset-library'
import { hasArea } from '@atlas-composer/preset-library'
import { geoArea } from 'd3-geo'

export interface PointGeometry {
  type: 'Point'
  coordinates: Position
}

export interface MultiPointGeometry {
  type: 'MultiPoint'
  coordinates: Position[]
}

export interface LineStringGeometry {
  type: 'LineString'
  coordinates: Position[]
}

export interface MultiLineStringGeometry {
  type: 'MultiLineString'
  coordinates: Position[][]
}

export type PointLikeGeometry = PointGeometry | MultiPointGeometry
export type LineGeometry = LineStringGeometry | MultiLineStringGeometry
export type ProjectableGeometry = PointLikeGeometry | LineGeometry | PolygonGeometry | MultiPolygonGeometry

export type FeatureProperties = Readonly<Record<string, unknown>>

export interface InputFeature<Properties extends FeatureProperties = FeatureProperties> {
  type: string
  id?: string | number
  properties?: Properties | null
  geometry: { type: string, coordinates?: unknown } | null
}

export interface InputFeatureCollection<Properties extends FeatureProperties = FeatureProperties> {
  type: string
  features: ReadonlyArray<InputFeature<Properties>>
}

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
const FLAT_AREA = 1e-12

export function isAreaGeometry(geometry: ProjectableGeometry): geometry is AreaGeometry {
  return geometry.type === 'Polygon' || geometry.type === 'MultiPolygon'
}

export function isLineGeometry(geometry: ProjectableGeometry): geometry is LineGeometry {
  return geometry.type === 'LineString' || geometry.type === 'MultiLineString'
}

function roundCoordinate(value: number): number {
  const rounded = Math.round(value * DECIMALS) / DECIMALS
  return rounded === 0 ? 0 : rounded
}

export function roundPosition(position: Position): Position {
  return position.map(roundCoordinate)
}

export function mapRings(geometry: AreaGeometry, convert: (ring: Ring) => Ring): AreaGeometry {
  return geometry.type === 'Polygon'
    ? { type: 'Polygon', coordinates: geometry.coordinates.map(convert) }
    : { type: 'MultiPolygon', coordinates: geometry.coordinates.map(polygon => polygon.map(convert)) }
}

export function mapPositions(geometry: AreaGeometry, convert: (position: Position) => Position): AreaGeometry {
  return mapRings(geometry, ring => ring.map(convert))
}

export function mapLinePositions(geometry: LineGeometry, convert: (position: Position) => Position): LineGeometry {
  return geometry.type === 'LineString'
    ? { type: 'LineString', coordinates: geometry.coordinates.map(convert) }
    : { type: 'MultiLineString', coordinates: geometry.coordinates.map(line => line.map(convert)) }
}

export function mapPointPositions(geometry: PointLikeGeometry, convert: (position: Position) => Position): PointLikeGeometry {
  return geometry.type === 'Point'
    ? { type: 'Point', coordinates: convert(geometry.coordinates) }
    : { type: 'MultiPoint', coordinates: geometry.coordinates.map(convert) }
}

/** Rounds longitudes and latitudes to six decimals, about ten centimeters, as RFC 7946, section 11.2, describes */
export function roundPositions(geometry: AreaGeometry): AreaGeometry {
  return mapPositions(geometry, roundPosition)
}

function signedArea(ring: Ring): number {
  let area = 0
  const origin = ring[0]
  if (!origin) {
    return 0
  }
  const [originX = 0, originY = 0] = origin
  for (let index = 0; index < ring.length - 1; index++) {
    const current = ring[index]
    const next = ring[index + 1]
    if (!current || !next) {
      continue
    }
    area += ((current[0] ?? 0) - originX) * ((next[1] ?? 0) - originY)
      - ((next[0] ?? 0) - originX) * ((current[1] ?? 0) - originY)
  }
  return area
}

function crossesAntimeridian(ring: Ring): boolean {
  let min = Infinity
  let max = -Infinity
  for (const position of ring) {
    const longitude = position[0] ?? 0
    min = Math.min(min, longitude)
    max = Math.max(max, longitude)
  }
  return max - min > 180
}

/** Orients geographic rings for d3-geo (exterior clockwise, holes counterclockwise), including rings crossing the antimeridian */
export function rewindToD3(geometry: AreaGeometry): AreaGeometry {
  const orientPolygon = (polygon: Ring[]) => polygon.map((ring, index) => {
    const isHole = index > 0
    if (crossesAntimeridian(ring)) {
      const area = geoArea({ type: 'Polygon', coordinates: [ring] })
      const needsReverse = isHole ? area < 2 * Math.PI : area > 2 * Math.PI
      return needsReverse ? [...ring].reverse() : ring
    }
    const counterclockwise = signedArea(ring) > 0
    return counterclockwise === isHole ? ring : [...ring].reverse()
  })
  return geometry.type === 'Polygon'
    ? { type: 'Polygon', coordinates: orientPolygon(geometry.coordinates) }
    : { type: 'MultiPolygon', coordinates: geometry.coordinates.map(orientPolygon) }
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
    exterior && hasArea([exterior]) ? [exterior, ...holes.filter(hole => hasArea([hole]))] : null)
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
    !exterior || isInverted([exterior]) ? null : [exterior, ...holes.filter(hole => !isInverted([exterior, hole]))])
}

/** Removes planar rings without area and holes whose area equals or exceeds their exterior ring */
export function withoutFlatOrOversizedPlanarRings(geometry: AreaGeometry): AreaGeometry | null {
  const hasPlanarArea = (ring: Ring) => Math.abs(signedArea(ring)) / 2 >= FLAT_AREA
  return filterPolygons(geometry, ([exterior, ...holes]) => {
    if (!exterior || !hasPlanarArea(exterior)) {
      return null
    }
    const exteriorArea = Math.abs(signedArea(exterior))
    return [exterior, ...holes.filter(hole => hasPlanarArea(hole) && Math.abs(signedArea(hole)) < exteriorArea)]
  })
}

function cleanLine(positions: readonly Position[]): Position[] | null {
  const kept: Position[] = []
  for (const position of positions) {
    const last = kept.at(-1)
    if (last && last[0] === position[0] && last[1] === position[1]) {
      continue
    }
    kept.push(position)
  }
  return kept.length >= 2 ? kept : null
}

export function cleanLineGeometry(geometry: LineGeometry): LineGeometry | null {
  const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
  const cleaned = lines.map(cleanLine).filter(line => line !== null)
  if (cleaned.length === 0) {
    return null
  }
  return cleaned.length === 1
    ? { type: 'LineString', coordinates: cleaned[0] ?? [] }
    : { type: 'MultiLineString', coordinates: cleaned }
}
