import type { Selection } from 'd3'
import type { CompositeProjection } from '@/services/projection/composite-projection'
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
}

export class GraticuleOverlayService {
  static applyGraticuleOverlays(
    svg: SVGSVGElement,
    config: InternalGraticuleConfig,
  ): void {
    if (!config.showGraticule) {
      return
    }

    debug('applyGraticuleOverlays: showGraticule=%s', config.showGraticule)

    const existingOverlay = select(svg).select('.graticule-overlays')
    if (!existingOverlay.empty()) {
      existingOverlay.remove()
    }

    if (!config.customComposite) {
      debug('No composite projection for graticule overlay')
      return
    }

    const overlayGroup = select(svg)
      .append('g')
      .classed('graticule-overlays', true)
      .attr('pointer-events', 'none')

    this.renderCompositeGraticule(overlayGroup, config.customComposite, config)

    if (overlayGroup.node()?.childNodes.length === 0) {
      overlayGroup.remove()
    }
  }

  private static renderCompositeGraticule(
    group: Selection<SVGGElement, unknown, null, undefined>,
    customComposite: CompositeProjection,
    config: InternalGraticuleConfig,
  ): void {
    const { width, height } = config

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
}
