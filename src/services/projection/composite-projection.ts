import type { ProjectionLike, SubProjectionEntry } from '@atlas-composer/projection-core'
import type { GeoProjection } from 'd3-geo'
import type { I18nValue } from '#types'

import type { CompositionBorder } from '@/core/positioning'
import type { ProjectionId, TerritoryCode } from '@/types/branded'
import type { ProjectionParameterProvider, ProjectionParameters } from '@/types/projection-parameters'
import type { ActiveTerritoryProvider, EntryProvider } from '@/types/territory'

import { applyRenderingParameters, boundsFromArray, buildCompositeProjection } from '@atlas-composer/projection-core'
import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { parameterRegistry } from '@/core/parameters'
import { applyPositioning, completeRotate, subProjectionAnchor, subProjectionScale } from '@/core/positioning'
import { FALLBACK_PROJECTION_ID } from '@/core/projections/defaults'
import { ProjectionFactory } from '@/core/projections/factory'
import { projectionRegistry } from '@/core/projections/registry'
import { drawingOrder } from '@/core/zones'
import { isConicProjection } from '@/types/d3-geo-extended'
import { logger } from '@/utils/logger'

const debug = logger.projection.composite

// Removes the floating-point noise of the d3 accessors (-3.0000000000000004)
function roundApplied<T extends number[]>(values: T): T {
  return values.map(value => Math.round(value * 1e9) / 1e9) as T
}

interface SubProjectionConfig {
  territoryCode: TerritoryCode
  territoryName: I18nValue
  projection: GeoProjection
  projectionType: ProjectionId
  translateOffset: [number, number]
  bounds?: [[number, number], [number, number]]
  // The center and rotate of the parameters, which the export writes, before placeCylindrical moves the cut of a cylindrical projection
  positioning: { center: [number, number], rotate: [number, number, number] }
}

interface ExportProviders {
  activeTerritoryProvider: ActiveTerritoryProvider
  parameterProvider: ProjectionParameterProvider
}

export class CompositeProjection {
  private subProjections: SubProjectionConfig[]
  private entryProvider: EntryProvider
  private parameterProvider: ProjectionParameterProvider
  private activeTerritoryProvider: ActiveTerritoryProvider
  private referenceScale?: number

  constructor(
    entryProvider: EntryProvider,
    parameterProvider: ProjectionParameterProvider,
    activeTerritoryProvider: ActiveTerritoryProvider,
    referenceScale?: number,
  ) {
    this.entryProvider = entryProvider
    this.parameterProvider = parameterProvider
    this.activeTerritoryProvider = activeTerritoryProvider
    this.referenceScale = referenceScale
    this.subProjections = this.readSubProjections()
  }

  private providers(): ExportProviders {
    return { activeTerritoryProvider: this.activeTerritoryProvider, parameterProvider: this.parameterProvider }
  }

  // The active entries that have a projection, in the order of the entries
  private readSubProjections({ activeTerritoryProvider, parameterProvider }: ExportProviders = this.providers()): SubProjectionConfig[] {
    const referenceScale = this.referenceScale ?? DEFAULT_REFERENCE_SCALE
    const activeCodes = activeTerritoryProvider.getActiveTerritoryCodes()

    return this.entryProvider.getEntries().flatMap((entry) => {
      const territoryCode = entry.code
      if (!activeCodes.has(territoryCode)) {
        return []
      }
      const parameters = parameterProvider.getEffectiveParameters(territoryCode)

      if (!parameters.projectionId) {
        debug('Skipping territory %s - not defined in preset (projectionId missing)', territoryCode)
        return []
      }

      const { projection, projectionId } = this.createProjectionByType(parameters.projectionId)
      projection.translate([0, 0])
      applyPositioning(projection, parameters, projectionId)
      projection.scale(subProjectionScale(referenceScale, parameters.scaleMultiplier ?? parameterRegistry.getDefaultValue('scaleMultiplier')))

      return [{
        territoryCode,
        territoryName: entry.name,
        projection,
        projectionType: parameters.projectionId as ProjectionId,
        translateOffset: parameters.translateOffset ?? parameterRegistry.getDefaultValue('translateOffset'),
        bounds: entry.bounds,
        positioning: {
          center: parameters.center ?? [0, 0],
          rotate: completeRotate(parameters.rotate),
        },
      }]
    })
  }

  // The projection and the id of the projection created, the fallback projection for an unknown id
  private createProjectionByType(projectionType: string): { projection: GeoProjection, projectionId: string } {
    const projection = ProjectionFactory.createById(projectionType)
    if (projection) {
      // The registry resolves the aliases and the case of the id
      return { projection, projectionId: projectionRegistry.get(projectionType)!.id }
    }

    debug('Failed to create projection: %s, falling back to Mercator', projectionType)
    return { projection: ProjectionFactory.createById(FALLBACK_PROJECTION_ID)!, projectionId: FALLBACK_PROJECTION_ID }
  }

  updateReferenceScale(newReferenceScale: number): void {
    this.referenceScale = newReferenceScale
  }

  // Null without an active territory; while the parameters of the active territories load, the sub-projections of the previous build stay
  build(width: number, height: number): GeoProjection | null {
    const subProjections = this.readSubProjections()

    if (subProjections.length > 0) {
      this.subProjections = subProjections
      subProjections.forEach(subProjection => this.placeSubProjection(subProjection, width, height))
    }
    else if (this.activeTerritoryProvider.getActiveTerritoryCodes().size === 0) {
      this.subProjections = []
    }

    // The composite of an empty list throws
    if (this.subProjections.length === 0) {
      return null
    }

    const entries: SubProjectionEntry[] = this.subProjections.map(subProj => ({
      id: subProj.territoryCode,
      projection: subProj.projection as unknown as ProjectionLike,
      bounds: subProj.bounds && boundsFromArray(subProj.bounds),
    }))

    return buildCompositeProjection({ entries }) as any
  }

  private placeSubProjection({ territoryCode, projection, translateOffset, bounds }: SubProjectionConfig, width: number, height: number) {
    const translate = subProjectionAnchor({ width, height }, translateOffset)
    projection.translate(translate)

    const { clipAngle, precision, pixelClipExtent } = this.parameterProvider.getEffectiveParameters(territoryCode)
    applyRenderingParameters(
      projection as unknown as ProjectionLike,
      { clipAngle, precision, pixelClipExtent, bounds: bounds && boundsFromArray(bounds) },
      translate,
    )
  }

  private drawnSubProjections(): SubProjectionConfig[] {
    return drawingOrder(this.subProjections, ({ territoryCode, bounds }) => ({ code: territoryCode, bounds }))
  }

  // In the order of the drawing
  getCompositionBorders(): CompositionBorder[] {
    return this.drawnSubProjections()
      .filter(sp => sp.bounds)
      .map((subProj) => {
        const currentClipExtent = subProj.projection.clipExtent?.()
        if (currentClipExtent) {
          return {
            territoryCode: subProj.territoryCode,
            bounds: [
              [currentClipExtent[0][0], currentClipExtent[0][1]],
              [currentClipExtent[1][0], currentClipExtent[1][1]],
            ] as [[number, number], [number, number]],
            point: subProj.projection.translate() as [number, number],
          }
        }

        if (!subProj.bounds)
          return null

        const [[minLon, minLat], [maxLon, maxLat]] = subProj.bounds

        const topLeft = subProj.projection([minLon, maxLat])
        const bottomRight = subProj.projection([maxLon, minLat])

        if (!topLeft || !bottomRight)
          return null

        return {
          territoryCode: subProj.territoryCode,
          bounds: [
            topLeft as [number, number],
            bottomRight as [number, number],
          ] as [[number, number], [number, number]],
          point: subProj.projection.translate() as [number, number],
        }
      })
      .filter(Boolean) as CompositionBorder[]
  }

  // The active territories, or the territories of other providers on the same entries: the unchecked territories, the territories that Reset all returns to
  exportConfig(providers: ExportProviders = this.providers()) {
    return {
      subProjections: this.readSubProjections(providers).map(sp => ({
        territoryCode: sp.territoryCode,
        territoryName: sp.territoryName,
        projectionType: sp.projectionType,
        ...providers.parameterProvider.getExportableParameters(sp.territoryCode),
        ...this.getExportedPositioning(sp),
        translateOffset: sp.translateOffset,
        bounds: sp.bounds,
      })),
    }
  }

  // The center and rotate before the placement of a cylindrical projection, and the parallels that the projection applies
  private getExportedPositioning({ projection, positioning }: SubProjectionConfig): Pick<ProjectionParameters, 'center' | 'rotate' | 'parallels'> {
    return {
      rotate: roundApplied(positioning.rotate),
      center: roundApplied(positioning.center),
      parallels: isConicProjection(projection) ? roundApplied(projection.parallels()) : undefined,
    }
  }

  getSubProjectionData(territoryCode: string): {
    projection: GeoProjection
    bounds?: [[number, number], [number, number]]
    scale: number
  } | undefined {
    const subProj = this.subProjections.find(sp => sp.territoryCode === territoryCode)
    if (!subProj) {
      return undefined
    }

    return {
      projection: subProj.projection,
      bounds: subProj.bounds,
      scale: subProj.projection.scale(),
    }
  }

  // In the order of the drawing
  getAllSubProjectionData(): Array<{
    territoryCode: TerritoryCode
    projectionId: ProjectionId
    projection: GeoProjection
    bounds?: [[number, number], [number, number]]
    scale: number
  }> {
    return this.drawnSubProjections().map(subProj => ({
      territoryCode: subProj.territoryCode,
      projectionId: subProj.projectionType,
      projection: subProj.projection,
      bounds: subProj.bounds,
      scale: subProj.projection.scale(),
    }))
  }
}

// A store gives the composite without its private members
export type CompositeView = Pick<CompositeProjection, 'getCompositionBorders' | 'getAllSubProjectionData'>
