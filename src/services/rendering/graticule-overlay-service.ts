import type { Selection } from 'd3'
import type { GeoProjection } from 'd3-geo'
import type { CompositeProjection } from '@/services/projection/composite-projection'
import type { ViewMode } from '@/types'
import type {
  GraticuleLevel,
  GraticuleOverlayConfig,
} from '@/types/graticule'
import { geoPath, select } from 'd3'
import { GraticuleService } from '@/services/rendering/graticule-service'
import { logger } from '@/utils/logger'

const debug = logger.render.overlay

interface InternalGraticuleConfig extends GraticuleOverlayConfig {
  customComposite?: CompositeProjection | null
  viewMode?: ViewMode
}

export class GraticuleOverlayService {
  static applyGraticuleOverlays(
    svg: SVGSVGElement,
    config: InternalGraticuleConfig,
  ): void {
    if (!config.showGraticule) {
      return
    }

    debug('applyGraticuleOverlays: showGraticule=%s, viewMode=%s', config.showGraticule, config.viewMode)

    const existingOverlay = select(svg).select('.graticule-overlays')
    if (!existingOverlay.empty()) {
      existingOverlay.remove()
    }

    if (!config.projection) {
      debug('No projection available for graticule overlay')
      return
    }

    const overlayGroup = select(svg)
      .append('g')
      .classed('graticule-overlays', true)
      .attr('pointer-events', 'none')

    if (config.viewMode === 'composite-custom' && config.customComposite) {
      debug('>>> Using COMPOSITE graticule rendering')
      this.renderCompositeGraticule(overlayGroup, config)
    }
    else {
      debug('>>> Using SIMPLE graticule rendering')
      this.renderSimpleGraticule(overlayGroup, config)
    }

    if (overlayGroup.node()?.childNodes.length === 0) {
      overlayGroup.remove()
    }
  }

  private static renderSimpleGraticule(
    group: Selection<SVGGElement, unknown, null, undefined>,
    config: InternalGraticuleConfig,
  ): void {
    const { projection, width, height } = config

    if (!projection) {
      return
    }

    let effectiveScale = config.effectiveScale
    if (!effectiveScale && typeof projection.scale === 'function') {
      effectiveScale = projection.scale()
    }
    effectiveScale = effectiveScale ?? 1000

    const level = GraticuleService.calculateLevel(effectiveScale)
    const geometry = GraticuleService.generateGeometry(level)

    this.renderGraticuleGeometry(group, geometry, level, projection, width, height, config.opacity)
  }

  private static renderCompositeGraticule(
    group: Selection<SVGGElement, unknown, null, undefined>,
    config: InternalGraticuleConfig,
  ): void {
    const { width, height, customComposite } = config

    if (!customComposite) {
      this.renderSimpleGraticule(group, config)
      return
    }

    const subProjections = customComposite.getAllSubProjectionData()

    if (subProjections.length === 0) {
      return
    }

    const territoryBorders = customComposite.getCompositionBorders(width, height)
    const screenBoundsMap = new Map<string, [[number, number], [number, number]]>()
    for (const border of territoryBorders) {
      screenBoundsMap.set(border.territoryCode, border.bounds)
    }

    const geometryCache = new Map<number, { geometry: GeoJSON.MultiLineString, level: GraticuleLevel }>()

    const defs = group.append('defs')
    let clipIdCounter = 0

    for (const subProj of subProjections) {
      const screenBounds = screenBoundsMap.get(subProj.territoryCode)
      if (!screenBounds) {
        continue
      }

      const level = GraticuleService.calculateLevel(subProj.scale)

      let cached = geometryCache.get(level.level)
      if (!cached) {
        const geometry = GraticuleService.generateGeometry(level)
        cached = { geometry, level }
        geometryCache.set(level.level, cached)
      }

      const pathGenerator = geoPath(subProj.projection)
      const pathData = pathGenerator(cached.geometry)
      if (!pathData) {
        continue
      }

      const clipId = `graticule-clip-${clipIdCounter++}`
      const [[x0, y0], [x1, y1]] = screenBounds

      defs.append('clipPath')
        .attr('id', clipId)
        .append('rect')
        .attr('x', Math.min(x0, x1))
        .attr('y', Math.min(y0, y1))
        .attr('width', Math.abs(x1 - x0))
        .attr('height', Math.abs(y1 - y0))

      const territoryGroup = group.append('g')
        .attr('class', `graticule-territory graticule-territory-${subProj.territoryCode} ${cached.level.className}`)
        .attr('clip-path', `url(#${clipId})`)

      const path = territoryGroup.append('path')
        .attr('d', pathData)
        .attr('fill', 'none')
        .attr('stroke', 'currentColor')
        .attr('stroke-opacity', config.opacity ?? cached.level.opacity)
        .attr('stroke-width', cached.level.strokeWidth)
        .attr('stroke-linecap', 'round')
        .attr('class', 'graticule-lines')

      if (cached.level.dashArray) {
        path.attr('stroke-dasharray', cached.level.dashArray.join(' '))
      }
    }
  }

  private static renderGraticuleGeometry(
    group: Selection<SVGGElement, unknown, null, undefined>,
    geometry: GeoJSON.MultiLineString,
    level: GraticuleLevel,
    projection: GeoProjection,
    width: number,
    height: number,
    opacityOverride?: number,
  ): void {
    const pathGenerator = geoPath(projection)
    const pathData = pathGenerator(geometry)

    if (!pathData) {
      return
    }

    const graticuleGroup = group
      .append('g')
      .classed('graticule', true)
      .classed(level.className, true)

    const clipId = `graticule-clip-${Math.random().toString(36).substr(2, 9)}`
    graticuleGroup
      .append('defs')
      .append('clipPath')
      .attr('id', clipId)
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', width)
      .attr('height', height)

    const path = graticuleGroup
      .append('path')
      .attr('d', pathData)
      .attr('clip-path', `url(#${clipId})`)
      .attr('fill', 'none')
      .attr('stroke', 'currentColor')
      .attr('stroke-width', level.strokeWidth)
      .attr('stroke-opacity', opacityOverride ?? level.opacity)
      .attr('stroke-linecap', 'round')

    if (level.dashArray) {
      path.attr('stroke-dasharray', level.dashArray.join(' '))
    }
  }
}
