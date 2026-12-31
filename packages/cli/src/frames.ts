import type { AreaGeometry, Position, Ring } from '@atlas-composer/preset-library'
import type { ProjectionLike, ProjectionLoader } from '@atlas-composer/projection-loader'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { LineGeometry, ProjectableGeometry } from './geojson.js'
import { rewindToRfc7946 } from '@atlas-composer/preset-library'
import { splitAreaAtAntimeridian, splitLineAtAntimeridian } from './antimeridian.js'
import {
  cleanLineGeometry,
  isAreaGeometry,
  isLineGeometry,
  mapLinePositions,
  mapPointPositions,
  mapPositions,
  mapRings,
  roundPosition,
  roundPositions,
  withoutFlatOrOversizedPlanarRings,
  withoutFlatRings,
  withoutStrayHoles,
} from './geojson.js'

/**
 * What the longitudes and latitudes of the composition are. `canvas`: a Web Mercator display draws them as the composition.
 * `main-frame`: the projection of the main frame draws them as the composition, and the territories of this frame keep
 * their own longitudes and latitudes.
 */
export type CoordinateSpace = 'canvas' | 'main-frame'

export interface ComposeOptions {
  /** `canvas` by default. The composition falls back to it when a frame has no place in the longitudes and latitudes of the main frame, as beside a map of the whole world */
  coordinateSpace?: CoordinateSpace
}

export type Rectangle = readonly [number, number, number, number]

export interface Frame {
  code: string
  projection: ProjectionLike
  rectangle: Rectangle
}

const DEGREES = 180 / Math.PI
export const SAME_PIXEL = 1e-6
const SIDE_STEP = 2

export function areaOf([left, top, right, bottom]: Rectangle): number {
  return Math.max(0, right - left) * Math.max(0, bottom - top)
}

export function framesOf(loader: ProjectionLoader, config: CompositeProjectionConfig): Frame[] {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const subProjections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })
  return [...subProjections].map(([code, projection]) => {
    const [[left, top], [right, bottom]] = projection.clipExtent?.() ?? [[0, 0], [width, height]]
    return { code, projection, rectangle: [Math.max(0, left), Math.max(0, top), Math.min(width, right), Math.min(height, bottom)] }
  })
}

export function mainFrameOf(frames: readonly Frame[]): Frame {
  const [first, ...others] = frames
  if (!first) {
    throw new Error('Composite configuration must contain at least one territory')
  }
  return others.reduce((main, frame) => areaOf(frame.rectangle) > areaOf(main.rectangle) + 1 ? frame : main, first)
}

function splitSides(ring: Ring, [left, top, right, bottom]: Rectangle): Ring {
  const isOn = (side: number, a: number, b: number) => Math.abs(a - side) < SAME_PIXEL && Math.abs(b - side) < SAME_PIXEL
  return ring.flatMap(([x1 = 0, y1 = 0], index) => {
    const [x0 = x1, y0 = y1] = ring[index - 1] ?? [x1, y1]
    const followsSide = isOn(left, x0, x1) || isOn(right, x0, x1) || isOn(top, y0, y1) || isOn(bottom, y0, y1)
    const steps = followsSide ? Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / SIDE_STEP)) : 1
    return Array.from({ length: steps }, (_, step): Position => step === steps - 1
      ? [x1, y1]
      : [x0 + (x1 - x0) * (step + 1) / steps, y0 + (y1 - y0) * (step + 1) / steps])
  })
}

function densifyPositions(positions: readonly Position[]): Position[] {
  return positions.flatMap(([x1 = 0, y1 = 0], index) => {
    if (index === 0) {
      return [[x1, y1]]
    }
    const [x0 = x1, y0 = y1] = positions[index - 1] ?? [x1, y1]
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / SIDE_STEP))
    return Array.from({ length: steps }, (_, step): Position => step === steps - 1
      ? [x1, y1]
      : [x0 + (x1 - x0) * (step + 1) / steps, y0 + (y1 - y0) * (step + 1) / steps])
  })
}

function densifyLineGeometry(geometry: LineGeometry, rectangle: Rectangle, isInset: boolean): LineGeometry {
  const densify = (line: Position[]) => isInset ? densifyPositions(line) : splitSides(line, rectangle)
  return geometry.type === 'LineString'
    ? { type: 'LineString', coordinates: densify(geometry.coordinates) }
    : { type: 'MultiLineString', coordinates: geometry.coordinates.map(densify) }
}

export function createMainFrameInverter(mainFrame: Frame): (position: Position, isInset: boolean) => Position | null {
  const { projection } = mainFrame
  return ([x = 0, y = 0]: Position, isInset: boolean): Position | null => {
    const point = projection.invert?.([x, y])
    if (!point || !point.every(Number.isFinite)) {
      return null
    }
    if (!isInset) {
      return point
    }
    const back = projection(point)
    const isSamePixel = back !== null && Math.hypot(back[0] - x, back[1] - y) < SAME_PIXEL
    return isSamePixel && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? point : null
  }
}

export function canvasToLongitudeLatitude({ width, height }: CompositeProjectionConfig['canvasDimensions']): (position: Position) => Position {
  const k = 2 * Math.PI / Math.max(width, height)
  return ([x = 0, y = 0]: Position): Position => [
    (x - width / 2) * k * DEGREES,
    (2 * Math.atan(Math.exp((height / 2 - y) * k)) - Math.PI / 2) * DEGREES,
  ]
}

export function cleanCanvasArea(geometry: AreaGeometry, toLongitudeLatitude: (position: Position) => Position): AreaGeometry | null {
  const nonFlatPixels = withoutFlatOrOversizedPlanarRings(geometry)
  const mapped = nonFlatPixels && mapPositions(nonFlatPixels, toLongitudeLatitude)
  const cleaned = mapped && withoutFlatOrOversizedPlanarRings(mapped)
  return cleaned && rewindToRfc7946(cleaned)
}

export function placeGeometryOnCanvas(
  geometry: ProjectableGeometry,
  toLongitudeLatitude: (position: Position) => Position,
): ProjectableGeometry | null {
  if (isAreaGeometry(geometry)) {
    return cleanCanvasArea(geometry, toLongitudeLatitude)
  }
  if (isLineGeometry(geometry)) {
    return cleanLineGeometry(mapLinePositions(geometry, toLongitudeLatitude))
  }
  return mapPointPositions(geometry, toLongitudeLatitude)
}

export function placeGeometryInMainFrame(
  geometry: ProjectableGeometry,
  rectangle: Rectangle,
  isInset: boolean,
  invert: (position: Position, isInset: boolean) => Position | null,
  densifyInsetAreas = false,
): { ok: false } | { ok: true, geometry: ProjectableGeometry | null } {
  let hasPlace = true
  const convert = (position: Position): Position => {
    const point = invert(position, isInset)
    if (!point) {
      hasPlace = false
      return position
    }
    return point
  }

  if (isAreaGeometry(geometry)) {
    const prepared = mapRings(geometry, ring => isInset && densifyInsetAreas ? densifyPositions(ring) : splitSides(ring, rectangle))
    const inverted = mapPositions(prepared, convert)
    if (!hasPlace) {
      return { ok: false }
    }
    const cleaned = withoutStrayHoles(inverted)
    const split = cleaned && splitAreaAtAntimeridian(cleaned)
    const rounded = split && withoutFlatRings(roundPositions(split))
    return { ok: true, geometry: rounded && rewindToRfc7946(rounded) }
  }

  if (isLineGeometry(geometry)) {
    const prepared = densifyLineGeometry(geometry, rectangle, isInset)
    const inverted = mapLinePositions(prepared, convert)
    if (!hasPlace) {
      return { ok: false }
    }
    const split = splitLineAtAntimeridian(inverted)
    const rounded = split && cleanLineGeometry(mapLinePositions(split, roundPosition))
    return { ok: true, geometry: rounded }
  }

  const inverted = mapPointPositions(geometry, convert)
  if (!hasPlace) {
    return { ok: false }
  }
  return { ok: true, geometry: mapPointPositions(inverted, roundPosition) }
}
