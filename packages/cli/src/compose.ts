/// <reference path="./d3-geo-projection.d.ts" />
import type { AreaGeometry, Position, Ring, TerritoryFeature } from '@atlas-composer/preset-library'
import type { ProjectionLike, ProjectionLoader } from '@atlas-composer/projection-loader'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoStream } from 'd3-geo'
import type { GeoJsonTerritories, GeoJsonTerritory } from './geojson.js'
import { rewindToRfc7946 } from '@atlas-composer/preset-library'
import { isZoneCode } from '@atlas-composer/specification'
import { geoClipRectangle } from 'd3-geo'
import { geoProject } from 'd3-geo-projection'
import { stitchAtAntimeridian, toRfc7946 } from './antimeridian.js'
import { mapPositions, mapRings, roundPositions, withoutFlatRings, withoutStrayHoles } from './geojson.js'

/**
 * What the longitudes and latitudes of the composition are. `canvas`: a Web Mercator display draws them as the composition.
 * `main-frame`: the projection of the main frame draws them as the composition, and the territories of this frame keep
 * their own longitudes and latitudes.
 */
export type CoordinateSpace = 'canvas' | 'main-frame'

export interface ComposeOptions {
  /** `canvas` by default. The composition falls back to it when an inset has no place in the longitudes and latitudes of the main frame, as beside a map of the whole world */
  coordinateSpace?: CoordinateSpace
}

/** A territory placed in the composition, with the code of the entry whose frame shows it */
export interface ComposedTerritory extends GeoJsonTerritory {
  properties: TerritoryFeature['properties'] & { frame: string }
}

export interface ComposedTerritories {
  /** The territories placed in the composition: one feature for each frame that shows a territory */
  collection: GeoJsonTerritories<ComposedTerritory>
  coordinateSpace: CoordinateSpace
  /** Code of the entry whose frame is the largest, in the coordinate space `main-frame` */
  mainFrame?: string
  canvasDimensions: { width: number, height: number }
  referenceScale: number
  /** Codes of the territories that the composite configuration leaves out */
  skippedCodes: string[]
  /** Codes of the territories that their frame, the zones or the canvas clip entirely */
  emptyCodes: string[]
}

/** A rectangle of the canvas: left, top, right, bottom */
type Rectangle = readonly [number, number, number, number]

interface Frame {
  code: string
  projection: ProjectionLike
  rectangle: Rectangle
}

/** The drawing of a territory in a frame, in pixels of the canvas */
interface Drawing {
  territory: TerritoryFeature
  frame: Frame
  geometry: AreaGeometry
}

const DEGREES = 180 / Math.PI

// In pixels: a point this close to a side of a frame is on it, and a point this close to another one is the same
const SAME_PIXEL = 1e-6

// In pixels: a side of a frame, straight on the canvas, bends in longitudes and latitudes
const SIDE_STEP = 2

function areaOf([left, top, right, bottom]: Rectangle): number {
  return Math.max(0, right - left) * Math.max(0, bottom - top)
}

// The part of each frame that the canvas shows
function framesOf(loader: ProjectionLoader, config: CompositeProjectionConfig): Frame[] {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const subProjections = loader.createSubProjections(config, { scale: referenceScale, translate: [width / 2, height / 2] })
  return [...subProjections].map(([code, projection]) => {
    const [[left, top], [right, bottom]] = projection.clipExtent?.() ?? [[0, 0], [width, height]]
    return { code, projection, rectangle: [Math.max(0, left), Math.max(0, top), Math.min(width, right), Math.min(height, bottom)] }
  })
}

/** The frames that show a territory: its own one, or each zone when it has no entry and the person did not uncheck it */
function frameSelector(config: CompositeProjectionConfig, frames: Frame[]): (code: string) => Frame[] {
  const byCode = new Map(frames.map(frame => [frame.code, frame]))
  const zones = frames.filter(({ code }) => isZoneCode(code))
  const unchecked = new Set(config.editor?.uncheckedTerritories?.map(({ code }) => code))
  return (code) => {
    const own = byCode.get(code)
    if (own) {
      return [own]
    }
    return unchecked.has(code) ? [] : zones
  }
}

// The first of the largest frames, to within a square pixel
function mainFrameOf([first, ...others]: Frame[]): Frame {
  return others.reduce((main, frame) => areaOf(frame.rectangle) > areaOf(main.rectangle) + 1 ? frame : main, first!)
}

function splitSides(ring: Ring, [left, top, right, bottom]: Rectangle): Ring {
  const isOn = (side: number, a: number, b: number) => Math.abs(a - side) < SAME_PIXEL && Math.abs(b - side) < SAME_PIXEL
  return ring.flatMap(([x1, y1], index) => {
    const [x0, y0] = ring[index - 1] ?? [x1, y1]
    const followsSide = isOn(left, x0!, x1!) || isOn(right, x0!, x1!) || isOn(top, y0!, y1!) || isOn(bottom, y0!, y1!)
    const steps = followsSide ? Math.max(1, Math.ceil(Math.hypot(x1! - x0!, y1! - y0!) / SIDE_STEP)) : 1
    return Array.from({ length: steps }, (_, step): Position => step === steps - 1
      ? [x1!, y1!]
      : [x0! + (x1! - x0!) * (step + 1) / steps, y0! + (y1! - y0!) * (step + 1) / steps])
  })
}

/**
 * Converts the drawings to the longitudes and latitudes of the main frame. Null when a point of an inset has no place there:
 * beside a map of the whole world, some projections invert it to nothing, to a latitude above 90 degrees or to another point of the map
 */
function placeInMainFrame(drawings: Drawing[], mainFrame: Frame): ComposedTerritory[] | null {
  const { projection } = mainFrame
  const invert = ([x, y]: Position, isInset: boolean): Position | null => {
    const point = projection.invert?.([x!, y!])
    if (!point || !point.every(Number.isFinite)) {
      return null
    }
    // The points of the main frame are on its map, where the projection can draw a point of the antimeridian on the other side
    if (!isInset) {
      return point
    }
    const back = projection(point)
    const isSamePixel = back !== null && Math.hypot(back[0] - x!, back[1] - y!) < SAME_PIXEL
    return isSamePixel && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? point : null
  }

  const placed: (TerritoryFeature & ComposedTerritory)[] = []
  for (const { territory, frame, geometry } of drawings) {
    let hasPlace = true
    const inverted = mapPositions(mapRings(geometry, ring => splitSides(ring, frame.rectangle)), (position) => {
      const point = invert(position, frame !== mainFrame)
      hasPlace &&= point !== null
      return point ?? position
    })
    if (!hasPlace) {
      return null
    }
    const cleaned = withoutStrayHoles(inverted)
    if (cleaned) {
      placed.push({ ...territory, properties: { ...territory.properties, frame: frame.code }, geometry: cleaned })
    }
  }

  return toRfc7946({ type: 'FeatureCollection', features: placed }).features.flatMap(({ geometry }, index) => {
    // The rounding can flatten a ring or turn it over, and comes last: the cut at the antimeridian computes each number again
    const rounded = withoutFlatRings(roundPositions(geometry))
    return rounded ? [{ type: 'Feature' as const, properties: placed[index]!.properties, geometry: rewindToRfc7946(rounded) }] : []
  })
}

/** Converts the drawings to longitudes and latitudes by the inverse of Web Mercator */
function placeOnCanvas(drawings: Drawing[], { width, height }: CompositeProjectionConfig['canvasDimensions']): ComposedTerritory[] {
  // The longer side of the canvas spans the 360° of longitude
  const k = 2 * Math.PI / Math.max(width, height)
  const toLongitudeLatitude = ([x, y]: Position): Position => [
    (x! - width / 2) * k * DEGREES,
    (2 * Math.atan(Math.exp((height / 2 - y!) * k)) - Math.PI / 2) * DEGREES,
  ]
  return drawings.map(({ territory, frame, geometry }) => ({
    type: 'Feature',
    properties: { ...territory.properties, frame: frame.code },
    geometry: rewindToRfc7946(mapPositions(geometry, toLongitudeLatitude)),
  }))
}

/**
 * Places each territory in the composition through the sub-projection of the frame that shows it, with its pieces cut at
 * the antimeridian joined, clipped to this frame and to the canvas, then converts the plane of the composition to
 * longitudes and latitudes.
 */
export function composeTerritories(
  loader: ProjectionLoader,
  config: CompositeProjectionConfig,
  territories: { features: ReadonlyArray<TerritoryFeature> },
  { coordinateSpace = 'canvas' }: ComposeOptions = {},
): ComposedTerritories {
  const { referenceScale, canvasDimensions: { width, height } } = config
  const frames = framesOf(loader, config)
  const framesShowing = frameSelector(config, frames)
  const clipToCanvas = geoClipRectangle(0, 0, width, height)

  const drawings: Drawing[] = []
  const skippedCodes: string[] = []
  const shownCodes: string[] = []

  for (const territory of territories.features) {
    const { code } = territory.properties
    const shownBy = framesShowing(code)
    if (shownBy.length === 0) {
      skippedCodes.push(code)
      continue
    }
    shownCodes.push(code)
    const stitched = stitchAtAntimeridian(territory)
    for (const frame of shownBy) {
      const stream = (output: GeoStream) => frame.projection.stream!(clipToCanvas(output)) as GeoStream
      const { geometry } = geoProject(stitched, { stream })
      if (geometry) {
        drawings.push({ territory, frame, geometry })
      }
    }
  }

  const mainFrame = mainFrameOf(frames)
  const placed = coordinateSpace === 'main-frame' ? placeInMainFrame(drawings, mainFrame) : null
  const features = placed ?? placeOnCanvas(drawings, { width, height })
  const placedCodes = new Set(features.map(({ properties }) => properties.code))

  return {
    collection: { type: 'FeatureCollection', features },
    ...(placed ? { coordinateSpace: 'main-frame', mainFrame: mainFrame.code } : { coordinateSpace: 'canvas' }),
    canvasDimensions: { width, height },
    referenceScale,
    skippedCodes,
    emptyCodes: shownCodes.filter(code => !placedCodes.has(code)),
  }
}
