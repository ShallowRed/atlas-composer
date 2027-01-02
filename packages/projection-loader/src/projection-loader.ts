import type { ProjectionLike as CoreProjectionLike, StreamLike, SubProjectionEntry } from '@atlas-composer/projection-core'
import type {
  CanvasDimensions,
  CompositeProjectionConfig,
  GeoBounds,
  TerritoryConfig,
  ValidationError,
} from '@atlas-composer/specification'

import {
  applyRenderingParameters,
  boundsFromArray,
  buildCompositeProjection,
  createPointCaptureStream,
  invertWithBoundsValidation,
  isPointInBounds,
  placeCylindrical,
} from '@atlas-composer/projection-core'
import {
  DEFAULT_SCALE_MULTIPLIER,
  isInsetOf,
  isZoneCode,
  resolveProjectionAlias,
  validateConfig,
} from '@atlas-composer/specification'

export interface ProjectionLike extends CoreProjectionLike {
  fitExtent?: (extent: [[number, number], [number, number]], object: any) => ProjectionLike
  fitSize?: (size: [number, number], object: any) => ProjectionLike
  fitWidth?: (width: number, object: any) => ProjectionLike
  fitHeight?: (height: number, object: any) => ProjectionLike
}

export interface CompositeFrame {
  code: string
  projection: ProjectionLike
  extent: [[number, number], [number, number]]
  bounds?: GeoBounds
}

export interface ProjectedPoint {
  code: string
  point: [number, number]
}

export interface LocatedPixel {
  code: string
  coordinates: [number, number]
}

export interface CompositeProjectionLike extends ProjectionLike {
  invert: (coordinates: [number, number]) => [number, number] | null
  scale: {
    (): number
    (scale: number): CompositeProjectionLike
  }
  translate: {
    (): [number, number]
    (translate: [number, number]): CompositeProjectionLike
  }
  fitSize: (size: [number, number], object: any) => CompositeProjectionLike
  fitExtent: (extent: [[number, number], [number, number]], object: any) => CompositeProjectionLike
  getCompositionBorders: () => string
  getFrames: () => CompositeFrame[]
  projectAll: (coordinates: [number, number]) => ProjectedPoint[]
  locatePixel: (point: [number, number]) => LocatedPixel | null
}

type PixelExtent = [[number, number], [number, number]]

interface TerritoryLayout {
  territory: TerritoryConfig
  factory: ProjectionFactory
  translateCoefficient: [number, number]
  clipCoefficients: [number, number, number, number] | null
}

interface BuiltEntry {
  entry: SubProjectionEntry
  bounds?: GeoBounds
}

export type ProjectionFactory = () => ProjectionLike

export interface LoaderOptions {
  width: number
  height: number
  enableClipping?: boolean
  debug?: boolean
}

export class ConfigValidationError extends Error {
  readonly errors: ValidationError[]

  constructor(errors: ValidationError[]) {
    super(`Invalid composite projection configuration:\n${errors.map(({ path, message }) => `- ${path}: ${message}`).join('\n')}`)
    this.name = 'ConfigValidationError'
    this.errors = errors
  }
}

function computeScaleFactor(
  canvasDimensions: CanvasDimensions,
  targetWidth: number,
  targetHeight: number,
): number {
  const widthRatio = targetWidth / canvasDimensions.width
  const heightRatio = targetHeight / canvasDimensions.height

  return Math.min(widthRatio, heightRatio)
}

function scaledCanvasExtent(
  canvasDimensions: CanvasDimensions,
  referenceScale: number,
  scale: number,
  translate: [number, number],
): PixelExtent {
  const factor = scale / referenceScale
  const halfWidth = (canvasDimensions.width / 2) * factor
  const halfHeight = (canvasDimensions.height / 2) * factor
  return [
    [translate[0] - halfWidth, translate[1] - halfHeight],
    [translate[0] + halfWidth, translate[1] + halfHeight],
  ]
}

function clampExtent(extent: PixelExtent, canvas: PixelExtent): PixelExtent | null {
  const x0 = Math.max(extent[0][0], canvas[0][0])
  const y0 = Math.max(extent[0][1], canvas[0][1])
  const x1 = Math.min(extent[1][0], canvas[1][0])
  const y1 = Math.min(extent[1][1], canvas[1][1])
  return x1 > x0 && y1 > y0 ? [[x0, y0], [x1, y1]] : null
}

function roundBorderCoordinate(value: number): number {
  return Number(value.toFixed(3)) + 0
}

function coversWorld(bounds: GeoBounds | undefined): boolean {
  return bounds !== undefined
    && bounds[0][0] === -180
    && bounds[0][1] === -90
    && bounds[1][0] === 180
    && bounds[1][1] === 90
}

function orderForDrawing<T extends { code: string, bounds?: GeoBounds }>(items: readonly T[]): T[] {
  const zones = items.filter(item => isZoneCode(item.code))
  if (zones.length === 0) {
    return [...items]
  }
  const territories = items.filter(item => !zones.includes(item))
  const worldZones = zones.filter(zone => coversWorld(zone.bounds))
  const insets = zones.filter(zone => territories.some(territory => isInsetOf(zone, territory)))
  return [
    ...worldZones,
    ...zones.filter(zone => !worldZones.includes(zone) && !insets.includes(zone)).reverse(),
    ...territories,
    ...insets.reverse(),
  ]
}

function assertValidConfig(config: CompositeProjectionConfig): void {
  const { valid, errors } = validateConfig(config)
  if (!valid) {
    throw new ConfigValidationError(errors)
  }
}

export interface SubProjectionOptions {
  /** Scale of the composite: `referenceScale` of the configuration draws it at its `canvasDimensions` */
  scale: number
  /** Position of the center of the canvas */
  translate: [number, number]
}

export class ProjectionLoader {
  private factories = new Map<string, ProjectionFactory>()

  register(id: string, factory: ProjectionFactory): void {
    this.factories.set(id, factory)
  }

  registerAll(factories: Record<string, ProjectionFactory>): void {
    for (const [id, factory] of Object.entries(factories)) {
      this.register(id, factory)
    }
  }

  unregister(id: string): boolean {
    return this.factories.delete(id)
  }

  clear(): void {
    this.factories.clear()
  }

  getRegistered(): string[] {
    return Array.from(this.factories.keys())
  }

  isRegistered(id: string): boolean {
    return this.factories.has(id)
  }

  load(config: CompositeProjectionConfig, options: LoaderOptions): CompositeProjectionLike {
    const { width, height, debug = false } = options

    assertValidConfig(config)

    const { referenceScale, canvasDimensions } = config
    const layouts = this.createLayouts(config)

    const scaleFactor = computeScaleFactor(canvasDimensions, width, height)
    let currentScale = referenceScale * scaleFactor
    let currentTranslate: [number, number] = [width / 2, height / 2]

    const rebuildEntries = (): BuiltEntry[] => {
      return layouts.map((layout) => {
        const proj = this.createSubProjectionFromLayout(
          layout,
          currentScale,
          currentTranslate,
          debug,
        )
        const { bounds } = layout.territory
        return {
          entry: {
            id: layout.territory.code,
            projection: proj,
            ...(bounds && { bounds: boundsFromArray(bounds) }),
          },
          ...(bounds && { bounds }),
        }
      })
    }

    let builtEntries = rebuildEntries()
    let entries = builtEntries.map(({ entry }) => entry)
    let baseProjection = buildCompositeProjection({ entries, debug })
    let captureState: {
      getCapturedPoint: () => [number, number] | null
      resetCapture: () => void
      streams: Array<{ entry: SubProjectionEntry, stream: StreamLike }>
    } | null = null

    const composite = ((coords: [number, number]) => baseProjection(coords)) as CompositeProjectionLike

    const rebuild = () => {
      builtEntries = rebuildEntries()
      entries = builtEntries.map(({ entry }) => entry)
      captureState = null
      baseProjection = buildCompositeProjection({ entries, debug })
    }

    const getFrames = (): CompositeFrame[] => {
      const canvas = scaledCanvasExtent(canvasDimensions, referenceScale, currentScale, currentTranslate)
      const frames: CompositeFrame[] = []
      for (const { entry, bounds } of builtEntries) {
        const rawExtent = entry.projection.clipExtent?.() ?? canvas
        const extent = clampExtent(rawExtent, canvas)
        if (!extent) {
          continue
        }
        frames.push({
          code: entry.id,
          projection: entry.projection,
          extent,
          ...(bounds && { bounds }),
        })
      }
      return orderForDrawing(frames)
    }

    const getCaptureState = () => {
      if (!captureState) {
        const { pointStream, getCapturedPoint, resetCapture } = createPointCaptureStream()
        captureState = {
          getCapturedPoint,
          resetCapture,
          streams: entries.map(entry => ({
            entry,
            stream: entry.projection.stream(pointStream),
          })),
        }
      }
      return captureState
    }

    composite.stream = stream => baseProjection.stream(stream)
    composite.invert = coords => invertWithBoundsValidation(coords, entries, { debug })?.coordinates ?? null

    composite.scale = function (s?: number): any {
      if (arguments.length === 0)
        return currentScale
      currentScale = s!
      rebuild()
      return composite
    } as CompositeProjectionLike['scale']

    composite.translate = function (t?: [number, number]): any {
      if (arguments.length === 0)
        return currentTranslate
      currentTranslate = t!
      rebuild()
      return composite
    } as CompositeProjectionLike['translate']

    composite.fitSize = function (size: [number, number], _object: any): CompositeProjectionLike {
      const [w, h] = size
      const newScaleFactor = computeScaleFactor(canvasDimensions, w, h)
      currentScale = referenceScale * newScaleFactor
      currentTranslate = [w / 2, h / 2]
      rebuild()
      return composite
    }

    composite.fitExtent = function (
      extent: [[number, number], [number, number]],
      object: any,
    ): CompositeProjectionLike {
      const x0 = extent[0][0]
      const y0 = extent[0][1]
      const x1 = extent[1][0]
      const y1 = extent[1][1]
      return composite.fitSize([x1 - x0, y1 - y0], object)
        .translate([(x0 + x1) / 2, (y0 + y1) / 2])
    }

    composite.getFrames = getFrames

    composite.getCompositionBorders = (): string => {
      const seen = new Set<string>()
      let path = ''
      for (const { extent: [[rawX0, rawY0], [rawX1, rawY1]] } of getFrames()) {
        const x0 = roundBorderCoordinate(rawX0)
        const y0 = roundBorderCoordinate(rawY0)
        const x1 = roundBorderCoordinate(rawX1)
        const y1 = roundBorderCoordinate(rawY1)
        if (x1 <= x0 || y1 <= y0) {
          continue
        }
        const key = `${x0},${y0},${x1},${y1}`
        if (seen.has(key)) {
          continue
        }
        seen.add(key)
        path += `M${x0},${y0}H${x1}V${y1}H${x0}Z`
      }
      return path
    }

    composite.projectAll = (coordinates: [number, number]): ProjectedPoint[] => {
      const [lon, lat] = coordinates
      const { getCapturedPoint, resetCapture, streams } = getCaptureState()
      const matches: ProjectedPoint[] = []

      for (const { entry, stream } of streams) {
        if (entry.bounds && isPointInBounds(lon, lat, entry.bounds)) {
          resetCapture()
          stream.point(lon, lat)
          const point = getCapturedPoint()
          if (point) {
            matches.push({ code: entry.id, point })
          }
        }
      }

      return matches
    }

    composite.locatePixel = (point: [number, number]): LocatedPixel | null => {
      const result = invertWithBoundsValidation(point, entries, { debug })
      return result && result.territoryId !== undefined
        ? { code: result.territoryId, coordinates: result.coordinates }
        : null
    }

    if (debug) {
      console.log('[CompositeProjection] Created with relative scaling:', {
        territories: config.territories.map(t => t.code),
        referenceScale,
        currentScale,
        scaleFactor,
      })
    }

    return composite
  }

  /**
   * Builds the sub-projection of each territory of a composite, with its clipping,
   * at the given scale and translation, defaulting to the configuration's canvas layout.
   */
  createSubProjections(config: CompositeProjectionConfig, options?: SubProjectionOptions): Map<string, ProjectionLike> {
    assertValidConfig(config)

    const scale = options?.scale ?? config.referenceScale
    const translate: [number, number] = options?.translate ?? [
      config.canvasDimensions.width / 2,
      config.canvasDimensions.height / 2,
    ]

    return new Map(this.createLayouts(config).map(layout => [
      layout.territory.code,
      this.createSubProjectionFromLayout(layout, scale, translate),
    ]))
  }

  private createLayouts(config: CompositeProjectionConfig): TerritoryLayout[] {
    const { referenceScale } = config

    return config.territories.map((territory) => {
      const factory = this.getFactory(territory.projection.id)
      const [offsetX, offsetY] = territory.layout.translateOffset
      const clip = territory.layout.pixelClipExtent

      return {
        territory,
        factory,
        translateCoefficient: [
          offsetX / referenceScale,
          offsetY / referenceScale,
        ] as [number, number],
        clipCoefficients: clip
          ? [
              clip[0] / referenceScale,
              clip[1] / referenceScale,
              clip[2] / referenceScale,
              clip[3] / referenceScale,
            ] as [number, number, number, number]
          : null,
      }
    })
  }

  private getFactory(projectionId: string): ProjectionFactory {
    const factory = this.factories.get(projectionId) ?? this.factories.get(resolveProjectionAlias(projectionId))
    if (!factory) {
      const registered = this.getRegistered()
      const availableList = registered.length > 0 ? registered.join(', ') : 'none'
      throw new Error(
        `Projection "${projectionId}" is not registered. `
        + `Available projections: ${availableList}. `
        + `Use loader.register('${projectionId}', factory) to register it.`,
      )
    }
    return factory
  }

  private createSubProjectionFromLayout(
    layout: TerritoryLayout,
    scale: number,
    translate: [number, number],
    debug?: boolean,
  ): ProjectionLike {
    const { territory, factory, translateCoefficient, clipCoefficients } = layout
    const parameters = territory.projection.parameters
    const projection = factory()
    const { center, rotate } = placeCylindrical(resolveProjectionAlias(territory.projection.id), parameters)

    if (center !== undefined && projection.center) {
      projection.center(center)
    }

    if (rotate !== undefined && projection.rotate) {
      const [lambda, phi, gamma = 0] = rotate
      projection.rotate([lambda, phi, gamma])
    }

    if (parameters.parallels !== undefined && projection.parallels) {
      projection.parallels(parameters.parallels)
    }

    const scaleMultiplier = parameters.scaleMultiplier ?? DEFAULT_SCALE_MULTIPLIER
    const territoryScale = scale * scaleMultiplier
    projection.scale(territoryScale)
    projection.translate([
      translate[0] + translateCoefficient[0] * scale,
      translate[1] + translateCoefficient[1] * scale,
    ])

    applyRenderingParameters(
      projection,
      {
        clipAngle: parameters.clipAngle,
        precision: parameters.precision,
        pixelClipExtent: clipCoefficients
          ? [clipCoefficients[0] * scale, clipCoefficients[1] * scale, clipCoefficients[2] * scale, clipCoefficients[3] * scale]
          : undefined,
        bounds: territory.bounds && boundsFromArray(territory.bounds),
      },
      projection.translate(),
    )

    if (debug) {
      console.log(`[Clipping] Applied clip for ${territory.code}:`, projection.clipExtent?.())
    }

    return projection
  }

  loadFromJSON(jsonString: string, options: LoaderOptions): CompositeProjectionLike {
    let config: unknown

    try {
      config = JSON.parse(jsonString)
    }
    catch (error) {
      throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }

    // load validates the parsed value
    return this.load(config as CompositeProjectionConfig, options)
  }
}
