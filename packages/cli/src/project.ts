/// <reference path="./d3-geo-projection.d.ts" />
import type { AreaGeometry, Position, Ring } from '@atlas-composer/preset-library'
import type { ProjectionLoader } from '@atlas-composer/projection-loader'
import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { GeoStream } from 'd3-geo'
import type { ComposeOptions, CoordinateSpace, Frame } from './frames.js'
import type {
  FeatureProperties,
  InputFeatureCollection,
  LineGeometry,
  ProjectableGeometry,
} from './geojson.js'
import { boxRects, resolveProjectionAlias } from '@atlas-composer/specification'
import { geoBounds, geoClipRectangle } from 'd3-geo'
import { geoProject } from 'd3-geo-projection'
import { stitchAreaGeometry } from './antimeridian.js'
import {
  areaOf,
  canvasToLongitudeLatitude,
  createMainFrameInverter,
  framesOf,
  mainFrameOf,
  placeGeometryInMainFrame,
  placeGeometryOnCanvas,
  SAME_PIXEL,
} from './frames.js'
import { cleanLineGeometry, rewindToD3, withoutFlatRings } from './geojson.js'

export type ProjectOptions = ComposeOptions

export interface ProjectedFeature<Properties extends FeatureProperties = FeatureProperties> {
  type: 'Feature'
  properties: Properties & { frame: string }
  geometry: ProjectableGeometry
}

export interface ProjectedFeatures<Properties extends FeatureProperties = FeatureProperties> {
  collection: { type: 'FeatureCollection', features: ProjectedFeature<Properties>[] }
  coordinateSpace: CoordinateSpace
  mainFrame?: string
  canvasDimensions: { width: number, height: number }
  referenceScale: number
  omittedCount: number
}

interface PhysicalFrameMember {
  code: string
  bounds?: GeoBounds
}

interface PhysicalFrame {
  frame: Frame
  projectionId: string
  isMainFrame: boolean
  members: PhysicalFrameMember[]
  unbounded: boolean
  stream: (output: GeoStream) => GeoStream
}

interface PreparedGeometry {
  geometry: ProjectableGeometry
  box?: GeoBounds
  partBoxes?: GeoBounds[]
}

interface ProjectedDrawing<Properties extends FeatureProperties> {
  featureIndex: number
  properties: Properties | null | undefined
  frameCode: string
  frame: Frame
  isMainFrame: boolean
  geometry: ProjectableGeometry
}

const SUPPORTED_TYPES = 'Point, MultiPoint, LineString, MultiLineString, Polygon or MultiPolygon'

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parsePosition(value: unknown, featureIndex: number): Position {
  if (!Array.isArray(value) || value.length < 2) {
    throw new Error(`Feature at index ${featureIndex} has an invalid position`)
  }
  const [longitude, latitude] = value
  if (typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    throw new Error(`Feature at index ${featureIndex} has an invalid longitude: ${String(longitude)}`)
  }
  if (typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90) {
    throw new Error(`Feature at index ${featureIndex} has an invalid latitude: ${String(latitude)}`)
  }
  return [longitude, latitude]
}

function parseLine(value: unknown, featureIndex: number): Position[] {
  if (!Array.isArray(value) || value.length < 2) {
    throw new Error(`Feature at index ${featureIndex} has a LineString with fewer than 2 positions`)
  }
  return value.map(position => parsePosition(position, featureIndex))
}

function parseRing(value: unknown, featureIndex: number): Ring {
  if (!Array.isArray(value) || value.length < 4) {
    throw new Error(`Feature at index ${featureIndex} has a polygon ring with fewer than 4 positions`)
  }
  const ring = value.map(position => parsePosition(position, featureIndex))
  const first = ring[0]
  const last = ring.at(-1)
  if (!first || !last || first[0] !== last[0] || first[1] !== last[1]) {
    throw new Error(`Feature at index ${featureIndex} has an unclosed polygon ring`)
  }
  return ring
}

function parsePolygonRings(value: unknown, featureIndex: number): Ring[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Feature at index ${featureIndex} has a polygon with no rings`)
  }
  return value.map(ring => parseRing(ring, featureIndex))
}

function parseGeometry(raw: unknown, featureIndex: number): ProjectableGeometry | null {
  if (raw === null) {
    return null
  }
  if (!isPlainObject(raw) || typeof raw.type !== 'string') {
    throw new Error(`Feature at index ${featureIndex} must have a geometry object or null`)
  }
  const { type, coordinates } = raw
  switch (type) {
    case 'Point':
      return { type: 'Point', coordinates: parsePosition(coordinates, featureIndex) }
    case 'MultiPoint': {
      if (!Array.isArray(coordinates)) {
        throw new TypeError(`Feature at index ${featureIndex} has invalid MultiPoint coordinates`)
      }
      if (coordinates.length === 0) {
        return null
      }
      return { type: 'MultiPoint', coordinates: coordinates.map(position => parsePosition(position, featureIndex)) }
    }
    case 'LineString':
      return { type: 'LineString', coordinates: parseLine(coordinates, featureIndex) }
    case 'MultiLineString': {
      if (!Array.isArray(coordinates)) {
        throw new TypeError(`Feature at index ${featureIndex} has invalid MultiLineString coordinates`)
      }
      if (coordinates.length === 0) {
        return null
      }
      return { type: 'MultiLineString', coordinates: coordinates.map(line => parseLine(line, featureIndex)) }
    }
    case 'Polygon': {
      if (!Array.isArray(coordinates)) {
        throw new TypeError(`Feature at index ${featureIndex} has invalid Polygon coordinates`)
      }
      if (coordinates.length === 0) {
        return null
      }
      return { type: 'Polygon', coordinates: parsePolygonRings(coordinates, featureIndex) }
    }
    case 'MultiPolygon': {
      if (!Array.isArray(coordinates)) {
        throw new TypeError(`Feature at index ${featureIndex} has invalid MultiPolygon coordinates`)
      }
      if (coordinates.length === 0) {
        return null
      }
      return { type: 'MultiPolygon', coordinates: coordinates.map(polygon => parsePolygonRings(polygon, featureIndex)) }
    }
    default:
      throw new Error(`Feature at index ${featureIndex} has unsupported geometry type "${type}". Expected ${SUPPORTED_TYPES}`)
  }
}

function prepareGeometry(geometry: ProjectableGeometry): PreparedGeometry | null {
  switch (geometry.type) {
    case 'Point':
    case 'MultiPoint':
      return { geometry }
    case 'LineString': {
      const cleaned = cleanLineGeometry(geometry)
      return cleaned ? { geometry: cleaned, box: geoBounds(cleaned) } : null
    }
    case 'MultiLineString': {
      const cleaned = cleanLineGeometry(geometry)
      if (!cleaned) {
        return null
      }
      if (cleaned.type === 'LineString') {
        return { geometry: cleaned, box: geoBounds(cleaned) }
      }
      return {
        geometry: cleaned,
        partBoxes: cleaned.coordinates.map(coordinates => geoBounds({ type: 'LineString', coordinates })),
      }
    }
    case 'Polygon':
    case 'MultiPolygon': {
      const nonFlat = withoutFlatRings(geometry)
      if (!nonFlat) {
        return null
      }
      const stitched = stitchAreaGeometry(rewindToD3(nonFlat))
      if (stitched.type === 'Polygon') {
        return { geometry: stitched, box: geoBounds(stitched) }
      }
      return {
        geometry: stitched,
        partBoxes: stitched.coordinates.map(coordinates => geoBounds({ type: 'Polygon', coordinates })),
      }
    }
  }
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, index) => Math.abs(value - (b[index] ?? NaN)) < SAME_PIXEL)
}

function sameOptionalNumbers(a: readonly number[] | undefined, b: readonly number[] | undefined): boolean {
  if (a === undefined && b === undefined) {
    return true
  }
  return a !== undefined && b !== undefined && sameNumbers(a, b)
}

function samePhysicalFrame(a: PhysicalFrame, projectionId: string, frame: Frame): boolean {
  return a.projectionId === projectionId
    && sameNumbers(a.frame.rectangle, frame.rectangle)
    && sameNumbers([a.frame.projection.scale()], [frame.projection.scale()])
    && sameNumbers(a.frame.projection.translate(), frame.projection.translate())
    && sameOptionalNumbers(a.frame.projection.center?.(), frame.projection.center?.())
    && sameOptionalNumbers(a.frame.projection.rotate?.(), frame.projection.rotate?.())
    && sameOptionalNumbers(a.frame.projection.parallels?.(), frame.projection.parallels?.())
    && (a.frame.projection.clipAngle?.() ?? null) === (frame.projection.clipAngle?.() ?? null)
    && (a.frame.projection.precision?.() ?? null) === (frame.projection.precision?.() ?? null)
}

function physicalFramesOf(
  config: CompositeProjectionConfig,
  frames: readonly Frame[],
  mainFrame: Frame,
): PhysicalFrame[] {
  const { width, height } = config.canvasDimensions
  const clipToCanvas = geoClipRectangle(0, 0, width, height)
  const territoryByCode = new Map(config.territories.map(territory => [territory.code, territory]))
  const groups: PhysicalFrame[] = []

  for (const frame of frames) {
    if (areaOf(frame.rectangle) === 0) {
      continue
    }
    const territory = territoryByCode.get(frame.code)
    if (!territory) {
      continue
    }
    const projectionId = resolveProjectionAlias(territory.projection.id)
    const member: PhysicalFrameMember = {
      code: frame.code,
      ...(territory.bounds !== undefined && { bounds: territory.bounds }),
    }
    const existing = groups.find(group => samePhysicalFrame(group, projectionId, frame))
    if (existing) {
      existing.members.push(member)
      existing.isMainFrame ||= frame.code === mainFrame.code
      existing.unbounded ||= member.bounds === undefined
    }
    else {
      groups.push({
        frame,
        projectionId,
        isMainFrame: frame.code === mainFrame.code,
        members: [member],
        unbounded: member.bounds === undefined,
        stream: output => frame.projection.stream(clipToCanvas(output)) as GeoStream,
      })
    }
  }

  return groups
}

function rectsOf(bounds: GeoBounds): GeoBounds[] {
  const [[west, south], [east, north]] = bounds
  if ((west === 180 && east === 180) || (west === -180 && east === -180)) {
    return [[[-180, south], [-180, north]], [[180, south], [180, north]]]
  }
  return boxRects(bounds)
}

function isPointInGeoBounds([longitude = 0, latitude = 0]: Position, bounds: GeoBounds): boolean {
  const longitudes = Math.abs(longitude) === 180 ? [-180, 180] : [longitude]
  return boxRects(bounds).some(([[west, south], [east, north]]) =>
    latitude >= south && latitude <= north && longitudes.some(lon => lon >= west && lon <= east))
}

function boxesMeet(a: GeoBounds, b: GeoBounds): boolean {
  return rectsOf(a).some(([[west, south], [east, north]]) =>
    rectsOf(b).some(([[otherWest, otherSouth], [otherEast, otherNorth]]) =>
      west <= otherEast && otherWest <= east && south <= otherNorth && otherSouth <= north))
}

function pointFrameCode(position: Position, group: PhysicalFrame): string | null {
  if (group.unbounded) {
    return group.frame.code
  }
  const match = group.members.find(member => member.bounds && isPointInGeoBounds(position, member.bounds))
  return match ? match.code : null
}

function boundsFrameCode(box: GeoBounds, group: PhysicalFrame): string | null {
  if (group.unbounded) {
    return group.frame.code
  }
  const match = group.members.find(member => member.bounds && boxesMeet(box, member.bounds))
  return match ? match.code : null
}

function selectForFrame(prepared: PreparedGeometry, group: PhysicalFrame): { frameCode: string, geometry: ProjectableGeometry } | null {
  const { geometry, box, partBoxes } = prepared
  if (geometry.type === 'Point') {
    const frameCode = pointFrameCode(geometry.coordinates, group)
    return frameCode ? { frameCode, geometry } : null
  }
  if (geometry.type === 'MultiPoint') {
    let frameCode: string | null = null
    const kept: Position[] = []
    for (const position of geometry.coordinates) {
      const code = pointFrameCode(position, group)
      if (code) {
        frameCode ??= code
        kept.push(position)
      }
    }
    return frameCode ? { frameCode, geometry: { type: 'MultiPoint', coordinates: kept } } : null
  }
  if (geometry.type === 'LineString' || geometry.type === 'Polygon') {
    const frameCode = box ? boundsFrameCode(box, group) : group.frame.code
    return frameCode ? { frameCode, geometry } : null
  }
  if (geometry.type === 'MultiLineString') {
    let frameCode: string | null = null
    const kept: Position[][] = []
    geometry.coordinates.forEach((line, index) => {
      const partBox = partBoxes?.[index]
      const code = partBox ? boundsFrameCode(partBox, group) : group.frame.code
      if (code) {
        frameCode ??= code
        kept.push(line)
      }
    })
    if (!frameCode) {
      return null
    }
    const subset: LineGeometry = kept.length === 1
      ? { type: 'LineString', coordinates: kept[0] ?? [] }
      : { type: 'MultiLineString', coordinates: kept }
    return { frameCode, geometry: subset }
  }
  let frameCode: string | null = null
  const kept: Ring[][] = []
  geometry.coordinates.forEach((polygon, index) => {
    const partBox = partBoxes?.[index]
    const code = partBox ? boundsFrameCode(partBox, group) : group.frame.code
    if (code) {
      frameCode ??= code
      kept.push(polygon)
    }
  })
  if (!frameCode) {
    return null
  }
  const subset: AreaGeometry = kept.length === 1
    ? { type: 'Polygon', coordinates: kept[0] ?? [] }
    : { type: 'MultiPolygon', coordinates: kept }
  return { frameCode, geometry: subset }
}

function withFrame<Properties extends FeatureProperties>(
  properties: Properties | null | undefined,
  frameCode: string,
): Properties & { frame: string } {
  const base = properties ? { ...properties } : {}
  const existing = Object.hasOwn(base, 'frame') ? (base as Record<string, unknown>).frame : undefined
  if (existing === undefined) {
    return { ...base, frame: frameCode } as Properties & { frame: string }
  }
  return base as Properties & { frame: string }
}

function placeDrawingsInMainFrame<Properties extends FeatureProperties>(
  drawings: readonly ProjectedDrawing<Properties>[],
  mainFrame: Frame,
): Array<{ featureIndex: number, feature: ProjectedFeature<Properties> }> | null {
  const invert = createMainFrameInverter(mainFrame)
  const placed: Array<{ featureIndex: number, feature: ProjectedFeature<Properties> }> = []
  for (const drawing of drawings) {
    const result = placeGeometryInMainFrame(drawing.geometry, drawing.frame.rectangle, !drawing.isMainFrame, invert, true)
    if (!result.ok) {
      return null
    }
    if (result.geometry) {
      placed.push({
        featureIndex: drawing.featureIndex,
        feature: {
          type: 'Feature',
          properties: withFrame(drawing.properties, drawing.frameCode),
          geometry: result.geometry,
        },
      })
    }
  }
  return placed
}

function placeDrawingsOnCanvas<Properties extends FeatureProperties>(
  drawings: readonly ProjectedDrawing<Properties>[],
  canvasDimensions: CompositeProjectionConfig['canvasDimensions'],
): Array<{ featureIndex: number, feature: ProjectedFeature<Properties> }> {
  const toLongitudeLatitude = canvasToLongitudeLatitude(canvasDimensions)
  const placed: Array<{ featureIndex: number, feature: ProjectedFeature<Properties> }> = []
  for (const drawing of drawings) {
    const geometry = placeGeometryOnCanvas(drawing.geometry, toLongitudeLatitude)
    if (geometry) {
      placed.push({
        featureIndex: drawing.featureIndex,
        feature: {
          type: 'Feature',
          properties: withFrame(drawing.properties, drawing.frameCode),
          geometry,
        },
      })
    }
  }
  return placed
}

/**
 * Projects a GeoJSON FeatureCollection (Point, MultiPoint, LineString, MultiLineString, Polygon, MultiPolygon)
 * into the composite coordinate space of a configuration, aligned with `composeTerritories`.
 */
export function projectFeatures<Properties extends FeatureProperties = FeatureProperties>(
  loader: ProjectionLoader,
  config: CompositeProjectionConfig,
  data: InputFeatureCollection<Properties>,
  { coordinateSpace = 'canvas' }: ProjectOptions = {},
): ProjectedFeatures<Properties> {
  if (!isPlainObject(data)) {
    throw new Error('Expected a GeoJSON FeatureCollection')
  }
  if (data.type !== 'FeatureCollection') {
    throw new Error(`Expected a GeoJSON FeatureCollection, received "${String(data.type)}"`)
  }
  if (!Array.isArray(data.features)) {
    throw new TypeError('FeatureCollection must have a features array')
  }

  const frames = framesOf(loader, config)
  const mainFrame = mainFrameOf(frames)
  const physicalFrames = physicalFramesOf(config, frames, mainFrame)
  const drawings: ProjectedDrawing<Properties>[] = []

  for (let featureIndex = 0; featureIndex < data.features.length; featureIndex++) {
    const rawFeature = data.features[featureIndex]
    if (!isPlainObject(rawFeature) || rawFeature.type !== 'Feature') {
      throw new Error(`Feature at index ${featureIndex} must be a GeoJSON Feature`)
    }
    const { properties } = rawFeature
    if (properties !== undefined && properties !== null && !isPlainObject(properties)) {
      throw new Error(`Feature at index ${featureIndex} has invalid properties`)
    }
    const parsed = parseGeometry(rawFeature.geometry, featureIndex)
    const prepared = parsed && prepareGeometry(parsed)
    if (!prepared) {
      continue
    }

    for (const group of physicalFrames) {
      const selected = selectForFrame(prepared, group)
      if (!selected) {
        continue
      }
      const { geometry } = geoProject(
        { type: 'Feature', properties: {}, geometry: selected.geometry },
        { stream: group.stream },
      )
      if (geometry) {
        drawings.push({
          featureIndex,
          properties: properties as Properties | null | undefined,
          frameCode: selected.frameCode,
          frame: group.frame,
          isMainFrame: group.isMainFrame,
          geometry,
        })
      }
    }
  }

  const inMainFrame = coordinateSpace === 'main-frame' ? placeDrawingsInMainFrame(drawings, mainFrame) : null
  const placed = inMainFrame ?? placeDrawingsOnCanvas(drawings, config.canvasDimensions)
  const placedIndices = new Set(placed.map(({ featureIndex }) => featureIndex))

  return {
    collection: { type: 'FeatureCollection', features: placed.map(({ feature }) => feature) },
    ...(inMainFrame ? { coordinateSpace: 'main-frame', mainFrame: mainFrame.code } : { coordinateSpace: 'canvas' }),
    canvasDimensions: config.canvasDimensions,
    referenceScale: config.referenceScale,
    omittedCount: data.features.length - placedIndices.size,
  }
}
