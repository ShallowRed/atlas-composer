import type { CanvasDimensions, CompositeProjectionConfig, GeoBounds, TerritoryConfig } from '@atlas-composer/specification'
import type { GeoStreamWrapper } from 'd3-geo'

import { inExtent } from '@atlas-composer/projection-core'
import { geoBounds } from 'd3-geo'
import { boxRects, insetsShowing, isZoneCode } from '@/core/zones'

export type {
  CompositePreviewFrame,
  CompositePreviewScene,
  GlobeFootprintBox,
  GlobeFootprintScene,
} from './preview'

type Point = [number, number]

export type Extent = [[number, number], [number, number]]

// A projection and the rectangle of the canvas that it draws, in the order in which a figure draws them
export interface ProjectionFrame {
  code: string
  projection: FrameProjection
  extent: Extent
  // The frame shows the map of the world
  isWorld?: boolean
}

export interface InvertibleProjection {
  (point: Point): Point | null
  invert?: (point: Point) => Point | null
}

// What the readers of a frame call on its projection: a d3 projection and a sub-projection of the loader both provide it
interface FrameProjection extends InvertibleProjection, GeoStreamWrapper {
  clipAngle?: () => number | null
  clipExtent?: { (): Extent | null, (extent: Extent | null): unknown }
  precision?: { (): number, (precision: number): unknown }
}

// A frame drawn later covers the labels of the frames under it, unless both frames share the same rounded extent
export function visibleLabels<L extends { frame: number, x: number, y: number }>(labels: L[], frames: Pick<ProjectionFrame, 'extent'>[]): L[] {
  const keys = frames.map(({ extent }) => extentKey(extent))
  return labels.filter(({ frame, x, y }) => {
    const ownKey = keys[frame]
    return !frames.some(({ extent }, index) => index > frame && keys[index] !== ownKey && inExtent(extent, [x, y]))
  })
}

export const ANTIMERIDIAN_LINE: GeoJSON.LineString = {
  type: 'LineString',
  coordinates: Array.from({ length: 161 }, (_, index): Point => [180, -80 + index]),
}

export function clampExtent([[x0, y0], [x1, y1]]: Extent, { width, height }: CanvasDimensions): Extent {
  const clampX = (value: number) => Math.max(0, Math.min(width, value))
  const clampY = (value: number) => Math.max(0, Math.min(height, value))
  return [[clampX(x0), clampY(y0)], [clampX(x1), clampY(y1)]]
}

// The whole pixels that an extent of the canvas touches, within an image of the canvas at a pixel ratio
export function pixelExtent(extent: Extent, canvas: CanvasDimensions, pixelRatio: number): Extent {
  const [[x0, y0], [x1, y1]] = clampExtent(extent, canvas)
  // A pixel ratio read from a browser zoom is a rounded number: 960 × 1.100000023841858 exceeds the 1056 pixels of the image
  return [
    [Math.floor(x0 * pixelRatio), Math.floor(y0 * pixelRatio)],
    [Math.min(Math.ceil(x1 * pixelRatio), Math.round(canvas.width * pixelRatio)), Math.min(Math.ceil(y1 * pixelRatio), Math.round(canvas.height * pixelRatio))],
  ]
}

// Runs a drawing with the clip of a projection moved to another extent. The other readers of the projection keep its own clip: the drawing returns nothing to wait for
export function withClipExtent({ projection, extent }: Pick<ProjectionFrame, 'projection' | 'extent'>, draw: () => undefined): void {
  const own = projection.clipExtent?.() ?? null
  if (!own) {
    draw()
    return
  }
  projection.clipExtent!(extent)
  try {
    draw()
  }
  finally {
    projection.clipExtent!(own)
  }
}

// Runs a drawing with the curves of a projection at most this far from their true line, in units of the canvas, then gives the projection its own precision back
export function withPrecision({ projection }: Pick<ProjectionFrame, 'projection'>, precision: number, draw: () => undefined): void {
  const own = projection.precision?.()
  if (own === undefined || own <= precision) {
    draw()
    return
  }
  projection.precision!(precision)
  try {
    draw()
  }
  finally {
    projection.precision!(own)
  }
}

export function hasNonEmptyExtent([[x0, y0], [x1, y1]]: Extent): boolean {
  return x1 > x0 && y1 > y0
}

export function extentKey([[x0, y0], [x1, y1]]: Extent): string {
  return `${Math.round(x0)},${Math.round(y0)},${Math.round(x1)},${Math.round(y1)}`
}

export interface FrameGroup {
  extent: Extent
  projection: FrameProjection
  codes: string[]
  territories: TerritoryConfig[]
}

// Clamps each frame to the canvas, drops empty frames, merges territories sharing one rounded frame, and sorts largest first
export function groupSharedFrames(config: CompositeProjectionConfig, frames: readonly ProjectionFrame[]): FrameGroup[] {
  const byCode = new Map(frames.map(frame => [frame.code, frame]))
  const grouped = new Map<string, FrameGroup>()

  for (const territory of config.territories) {
    const frame = byCode.get(territory.code)
    if (!frame) {
      continue
    }
    const clamped = clampExtent(frame.extent, config.canvasDimensions)
    if (!hasNonEmptyExtent(clamped)) {
      continue
    }
    const key = extentKey(clamped)
    const existing = grouped.get(key)
    if (existing) {
      existing.codes.push(territory.code)
      existing.territories.push(territory)
    }
    else {
      grouped.set(key, {
        extent: clamped,
        projection: frame.projection,
        codes: [territory.code],
        territories: [territory],
      })
    }
  }

  const area = ([[x0, y0], [x1, y1]]: Extent) => (x1 - x0) * (y1 - y0)
  return [...grouped.values()].sort((a, b) => area(b.extent) - area(a.extent))
}

// The codes of the entries that show a contour, its own frame first, then in the order of the entries: a territory with its own frame is drawn there and in the insets that show a part of it; a territory without one is drawn in every zone that it meets
function codesShowing(feature: GeoJSON.Feature<GeoJSON.Geometry, { code: string }>, { territories }: CompositeProjectionConfig): string[] {
  const own = territories.find(({ code }) => code === feature.properties.code)
  if (own) {
    return [own.code, ...insetsShowing(own.bounds, territories).map(({ code }) => code)]
  }
  const zones = territories.filter(({ code }) => isZoneCode(code))
  if (zones.length === 0) {
    return []
  }
  const box = geoBounds(feature) as GeoBounds
  return zones.flatMap(({ code, bounds }) => bounds !== undefined && boxesMeet(box, bounds) ? [code] : [])
}

// Assigns each contour to the first entry that shows it
export function assignContoursToFrames<T extends GeoJSON.Feature<GeoJSON.Geometry, { code: string }>>(
  features: readonly T[],
  config: CompositeProjectionConfig,
): Array<{ feature: T, frameCode: string }> {
  return features.flatMap((feature) => {
    const [frameCode] = codesShowing(feature, config)
    return frameCode === undefined ? [] : [{ feature, frameCode }]
  })
}

export function contoursByFrame<T extends GeoJSON.Feature<GeoJSON.Geometry, { code: string }>>(
  features: readonly T[],
  config: CompositeProjectionConfig,
): Map<string, T[]> {
  const contours = new Map<string, T[]>()
  for (const feature of features) {
    for (const code of codesShowing(feature, config)) {
      contours.set(code, [...contours.get(code) ?? [], feature])
    }
  }
  return contours
}

export interface LongitudeSpan {
  center: number
  span: number
}

// Minimal circular longitude arc covering the boxes, including across the antimeridian
export function longitudeSpan(boxes: readonly GeoBounds[]): LongitudeSpan {
  if (boxes.length === 0) {
    return { center: 0, span: 0 }
  }

  const intervals: Array<[number, number]> = []
  for (const [[west], [east]] of boxes) {
    if (west <= -180 && east >= 180) {
      return { center: 0, span: 360 }
    }
    const length = west <= east ? east - west : (east + 360) - west
    if (length >= 360) {
      return { center: 0, span: 360 }
    }
    const start = ((west % 360) + 360) % 360
    if (start + length <= 360) {
      intervals.push([start, start + length])
    }
    else {
      intervals.push([start, 360], [0, start + length - 360])
    }
  }

  intervals.sort((a, b) => a[0] - b[0])
  const merged: Array<[number, number]> = []
  for (const [start, end] of intervals) {
    const previous = merged[merged.length - 1]
    if (!previous || start > previous[1]) {
      merged.push([start, end])
    }
    else {
      previous[1] = Math.max(previous[1], end)
    }
  }

  let maxGap = -1
  let gapEnd = 0
  for (let index = 0; index < merged.length; index++) {
    const next = merged[(index + 1) % merged.length]!
    const gap = (index + 1 < merged.length ? next[0] : next[0] + 360) - merged[index]![1]
    if (gap > maxGap) {
      maxGap = gap
      gapEnd = next[0]
    }
  }

  const span = Math.max(0, 360 - maxGap)
  if (span >= 360) {
    return { center: 0, span: 360 }
  }
  const mid = (gapEnd + span / 2) % 360
  return { center: mid > 180 ? mid - 360 : mid, span }
}

const ROUND_TRIP_TOLERANCE = 0.5

// The longitude and latitude of a pixel, when they project back to it within half a pixel: outside the globe, the inverse returns a point that projects elsewhere
export function invertOnGlobe(projection: InvertibleProjection, point: Point): Point | null {
  const inverse = projection.invert?.(point)
  // Above the globe, the inverse of a Natural Earth can give a latitude beyond a pole that projects back to the pixel
  if (!inverse || !Number.isFinite(inverse[0]) || !(Math.abs(inverse[1]) <= 90)) {
    return null
  }
  const back = projection(inverse)
  return back !== null && Math.abs(back[0] - point[0]) <= ROUND_TRIP_TOLERANCE && Math.abs(back[1] - point[1]) <= ROUND_TRIP_TOLERANCE ? inverse : null
}

const POINTS_PER_SIDE = 17
// The edge of a frame curves between two of its points on the globe
const BOX_MARGIN = 1
const MAX_BOX_LATITUDE = 85

// The box of the points along the edge of the frame of a projection, inverted on the globe and widened by a degree, [[west, south], [east, north]]; null when a point of the edge has no inverse on the globe, when the frame crosses the meridian 180 or comes near a pole, as the edge then leaves out a part of the frame
export function frameBox(projection: InvertibleProjection & { clipExtent?: () => Extent | null }): GeoBounds | null {
  const extent = projection.clipExtent?.()
  if (!extent) {
    return null
  }
  const [[x0, y0], [x1, y1]] = extent
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < POINTS_PER_SIDE; i++) {
    const t = i / (POINTS_PER_SIDE - 1)
    const x = x0 + (x1 - x0) * t
    const y = y0 + (y1 - y0) * t
    for (const point of [[x, y0], [x, y1], [x0, y], [x1, y]] as Point[]) {
      const inverse = invertOnGlobe(projection, point)
      if (!inverse) {
        return null
      }
      west = Math.min(west, inverse[0])
      east = Math.max(east, inverse[0])
      south = Math.min(south, inverse[1])
      north = Math.max(north, inverse[1])
    }
  }
  const box: GeoBounds = [[west - BOX_MARGIN, south - BOX_MARGIN], [east + BOX_MARGIN, north + BOX_MARGIN]]
  return box[1][0] - box[0][0] > 180 || box[0][1] < -MAX_BOX_LATITUDE || box[1][1] > MAX_BOX_LATITUDE ? null : box
}

// A box meets the box of a frame; as with geoBounds of d3-geo, the west of a box that crosses the meridian 180 exceeds its east, and the box counts as its two parts on each side of the meridian
export function boxesMeet(box: GeoBounds, frame: GeoBounds): boolean {
  return boxRects(box).some(([[west, south], [east, north]]) =>
    boxRects(frame).some(([[frameWest, frameSouth], [frameEast, frameNorth]]) =>
      west <= frameEast && frameWest <= east && south <= frameNorth && frameSouth <= north))
}

// A geometry with its box, and the box of each polygon of a multipolygon
export interface BoxedGeometry {
  geometry: GeoJSON.Geometry
  box: GeoBounds
  polygons?: { coordinates: GeoJSON.Position[][], box: GeoBounds }[]
}

export function boxedGeometry(geometry: GeoJSON.Geometry): BoxedGeometry {
  const box = geoBounds(geometry)
  if (geometry.type !== 'MultiPolygon') {
    return { geometry, box }
  }
  const polygons = geometry.coordinates.map(coordinates => ({ coordinates, box: geoBounds({ type: 'Polygon', coordinates }) }))
  return { geometry, box, polygons }
}

// The polygons of a geometry whose box meets the box of a frame, null when none does, and the whole geometry without a box of the frame. d3 clips
// a polygon outside the frame whole and draws each polygon of a multipolygon apart, so these polygons give the path of the whole geometry
export function geometryInFrame({ geometry, box, polygons }: BoxedGeometry, frame: GeoBounds | null): GeoJSON.Geometry | null {
  if (frame === null) {
    return geometry
  }
  if (!boxesMeet(box, frame)) {
    return null
  }
  if (!polygons) {
    return geometry
  }
  const kept = polygons.filter(polygon => boxesMeet(polygon.box, frame))
  if (kept.length === polygons.length) {
    return geometry
  }
  return kept.length === 0 ? null : { type: 'MultiPolygon', coordinates: kept.map(({ coordinates }) => coordinates) }
}

// The scale k from the origin of the view and the translation t that carry the previous projection of a frame onto the current one
export interface FrameMapping {
  k: number
  t: Point
}

// A rectangle of the image of a previous render, and the rectangle of the current view that shows it
export interface FramePlacement {
  code: string
  from: Extent
  to: Extent
}

const MAPPING_TOLERANCE = 0.5

const mapPoint = ({ k, t }: FrameMapping, [x, y]: Point): Point => [k * x + t[0], k * y + t[1]]

// The current projection of a frame equals the previous one up to a scale and a translation: the scale comes from the center of the previous frame and a point halfway to one of its corners, and the relation is checked on every point among the center, the halfway points and the corners that the previous frame draws on the globe
export function frameMapping(previous: ProjectionFrame, current: ProjectionFrame): FrameMapping | null {
  // A built-in composite projection has no clipAngle
  if ((previous.projection.clipAngle?.() ?? null) !== (current.projection.clipAngle?.() ?? null)) {
    return null
  }
  const [[x0, y0], [x1, y1]] = previous.extent
  const center: Point = [(x0 + x1) / 2, (y0 + y1) / 2]
  const corners: Point[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  const halfway = corners.map(([x, y]): Point => [(center[0] + x) / 2, (center[1] + y) / 2])
  const located = (point: Point) => {
    const geographic = invertOnGlobe(previous.projection, point)
    const projected = geographic && current.projection(geographic)
    return projected ? { point, projected } : null
  }
  const origin = located(center)
  const around = halfway.map(located)
  const firstPair = around.findIndex((a, i) => a && around[(i + 1) % around.length])
  if (!origin || firstPair === -1) {
    return null
  }
  const a = around[firstPair]!
  const k = Math.hypot(a.projected[0] - origin.projected[0], a.projected[1] - origin.projected[1])
    / Math.hypot(a.point[0] - origin.point[0], a.point[1] - origin.point[1])
  const mapping: FrameMapping = { k, t: [origin.projected[0] - k * center[0], origin.projected[1] - k * center[1]] }
  const checked = [origin, ...around, ...corners.map(located)].filter(located => located !== null)
  const holds = checked.every(({ point, projected }) => {
    const [x, y] = mapPoint(mapping, point)
    return Math.abs(x - projected[0]) <= MAPPING_TOLERANCE && Math.abs(y - projected[1]) <= MAPPING_TOLERANCE
  })
  return holds ? mapping : null
}

// For each current frame whose projection is the previous one of its code up to a scale and a translation, the part of the previous image that it shows
export function provisionalPlacements(previous: ProjectionFrame[], current: ProjectionFrame[]): FramePlacement[] {
  const previousByCode = new Map(previous.map(frame => [frame.code, frame]))
  return current.flatMap((frame) => {
    const before = previousByCode.get(frame.code)
    const mapping = before && frameMapping(before, frame)
    if (!mapping) {
      return []
    }
    const [[px0, py0], [px1, py1]] = [mapPoint(mapping, before.extent[0]), mapPoint(mapping, before.extent[1])]
    const [[cx0, cy0], [cx1, cy1]] = frame.extent
    const to: Extent = [[Math.max(px0, cx0), Math.max(py0, cy0)], [Math.min(px1, cx1), Math.min(py1, cy1)]]
    if (to[0][0] >= to[1][0] || to[0][1] >= to[1][1]) {
      return []
    }
    const back = ([x, y]: Point): Point => [(x - mapping.t[0]) / mapping.k, (y - mapping.t[1]) / mapping.k]
    return [{ code: frame.code, from: [back(to[0]), back(to[1])], to }]
  })
}
