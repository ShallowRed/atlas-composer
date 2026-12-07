import type { GeoProjection } from 'd3-geo'
import type { MapData } from '@/core/positioning/world'
import type { ProjectionParameters } from '@/types/projection-parameters'
import { parameterRegistry } from '@/core/parameters'
import { applyPositioning } from '@/core/positioning'
import { conformalWorld, worldPositioning } from '@/core/positioning/world'
import { ProjectionFactory } from '@/core/projections/factory'
import { projectionRegistry } from '@/core/projections/registry'
import { isConicProjection } from '@/types/d3-geo-extended'
import { logger } from '@/utils/logger'

const debug = logger.projection.service

// The margin between the outline of the fitted domain and the edge of the map, as a fraction of each side, so that maps
// of different sizes keep the ratios of their scales
const FIT_MARGIN = 0.05

export class ProjectionService {
  private projectionParams: ProjectionParameters | null = null
  private autoFitDomainEnabled: boolean = true

  setProjectionParams(params: ProjectionParameters): void {
    this.projectionParams = params
  }

  setAutoFitDomain(enabled: boolean): void {
    this.autoFitDomainEnabled = enabled
  }

  private getParams(): ProjectionParameters {
    return this.projectionParams ?? {}
  }

  getD3Projection(
    type: string,
    data: MapData,
    width: number,
    height: number,
    fitToSphere = false,
  ): GeoProjection | null {
    const definition = projectionRegistry.get(type)
    if (!definition) {
      debug('Projection not found for D3: %s', type)
      return null
    }

    const params = this.getParams()
    const projection = ProjectionFactory.createById(definition.id)

    if (!projection) {
      debug('Failed to create D3 projection: %s', type)
      return null
    }

    applyPositioning(projection, fitToSphere ? worldPositioning(projection, params) : params, 'global')

    const insetX = FIT_MARGIN * width
    const insetY = FIT_MARGIN * height
    const isConformalWorld = fitToSphere && definition.id === 'conic-conformal' && isConicProjection(projection)
    const domain = isConformalWorld
      ? conformalWorld(projection, projection.parallels(), data)
      : fitToSphere ? { type: 'Sphere' as const } : data
    projection.fitExtent(
      [[insetX, insetY], [width - insetX, height - insetY]],
      domain as any,
    )
    // The outline of the sphere goes to infinity
    if (isConformalWorld) {
      projection.clipExtent([[0, 0], [width, height]])
    }

    const scaleMultiplier = (params.scaleMultiplier as number | undefined) ?? parameterRegistry.getDefaultValue('scaleMultiplier')
    if (scaleMultiplier !== 1.0 && !this.autoFitDomainEnabled) {
      const currentScale = projection.scale()
      projection.scale(currentScale * scaleMultiplier)
    }

    debug('Created fitted D3 projection: %s (%dx%d)', type, width, height)
    return projection
  }
}
