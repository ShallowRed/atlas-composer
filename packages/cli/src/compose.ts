/// <reference path="./d3-geo-projection.d.ts" />
import type { AreaGeometry, TerritoryFeature } from '@atlas-composer/preset-library'
import type { ProjectionLoader } from '@atlas-composer/projection-loader'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeoStream } from 'd3-geo'
import type { ComposeOptions, CoordinateSpace, Frame } from './frames.js'
import type { GeoJsonTerritories, GeoJsonTerritory } from './geojson.js'
import { geoClipRectangle } from 'd3-geo'
import { geoProject } from 'd3-geo-projection'
import { stitchAtAntimeridian } from './antimeridian.js'
import { entrySelector } from './entries.js'
import {
  canvasToLongitudeLatitude,
  cleanCanvasArea,
  createMainFrameInverter,
  framesOf,
  mainFrameOf,
  placeGeometryInMainFrame,
} from './frames.js'
import { isAreaGeometry } from './geojson.js'

export type { ComposeOptions, CoordinateSpace } from './frames.js'
export type {
  FeatureProperties,
  InputFeature,
  InputFeatureCollection,
  LineStringGeometry,
  MultiLineStringGeometry,
  MultiPointGeometry,
  PointGeometry,
  ProjectableGeometry,
} from './geojson.js'
export { projectFeatures } from './project.js'
export type { ProjectedFeature, ProjectedFeatures, ProjectOptions } from './project.js'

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

/** The drawing of a territory in a frame, in pixels of the canvas */
interface Drawing {
  territory: TerritoryFeature
  frame: Frame
  geometry: AreaGeometry
}

function placeInMainFrame(drawings: readonly Drawing[], mainFrame: Frame): ComposedTerritory[] | null {
  const invert = createMainFrameInverter(mainFrame)
  const placed: ComposedTerritory[] = []
  for (const { territory, frame, geometry } of drawings) {
    const result = placeGeometryInMainFrame(geometry, frame.rectangle, frame !== mainFrame, invert)
    if (!result.ok) {
      return null
    }
    if (result.geometry && isAreaGeometry(result.geometry)) {
      placed.push({
        type: 'Feature',
        properties: { ...territory.properties, frame: frame.code },
        geometry: result.geometry,
      })
    }
  }
  return placed
}

function placeOnCanvas(drawings: readonly Drawing[], canvasDimensions: CompositeProjectionConfig['canvasDimensions']): ComposedTerritory[] {
  const toLongitudeLatitude = canvasToLongitudeLatitude(canvasDimensions)
  const placed: ComposedTerritory[] = []
  for (const { territory, frame, geometry } of drawings) {
    const cleaned = cleanCanvasArea(geometry, toLongitudeLatitude)
    if (cleaned) {
      placed.push({
        type: 'Feature',
        properties: { ...territory.properties, frame: frame.code },
        geometry: cleaned,
      })
    }
  }
  return placed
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
  const framesShowing = entrySelector(config, frames)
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
      const stream = (output: GeoStream) => frame.projection.stream(clipToCanvas(output)) as GeoStream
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
