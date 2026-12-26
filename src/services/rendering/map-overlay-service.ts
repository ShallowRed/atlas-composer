import type { Selection } from 'd3'
import type { CompositeView } from '@/services/projection/composite-projection'
import { geoPath, select } from 'd3'
import { boxOutline, isInsetOf } from '@/core/zones'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface OverlayConfig {
  showBorders: boolean
  showLimits: boolean
  width: number
  height: number
  customComposite?: CompositeView | null
}

export class MapOverlayService {
  static boundsToRect(bounds: [[number, number], [number, number]]): Rect {
    const [[x1, y1], [x2, y2]] = bounds
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    }
  }

  static computeSceneBBox(width: number, height: number, _inset: number = 0): Rect {
    return {
      x: 0,
      y: 0,
      width,
      height,
    }
  }

  static applyOverlays(svg: SVGSVGElement, config: OverlayConfig): void {
    if (!config.showBorders && !config.showLimits) {
      return
    }

    const overlayGroup = select(svg)
      .append('g')
      .classed('map-overlays', true)
      .attr('pointer-events', 'none')

    if (config.showBorders) {
      this.renderCustomCompositeBorders(overlayGroup, config)
    }

    if (config.showLimits) {
      const sceneBounds = this.computeSceneBBox(config.width, config.height)
      if (sceneBounds && sceneBounds.width > 0 && sceneBounds.height > 0) {
        this.renderMapLimits(overlayGroup, sceneBounds)
      }
    }

    if (overlayGroup.node()?.childNodes.length === 0) {
      overlayGroup.remove()
    }
  }

  private static compositionBorderStyle(
    selection: Selection<any, any, any, any>,
  ): void {
    selection
      .attr('class', 'composition-border')
      .attr('fill', 'none')
      .attr('stroke', ' color-mix(in oklch, var(--color-neutral) 50%, var(--color-base-100))')
      .attr('stroke-width', 1)
  }

  private static renderCustomCompositeBorders(
    overlayGroup: Selection<any, any, any, any>,
    config: OverlayConfig,
  ): void {
    const composite = config.customComposite
    if (!composite) {
      return
    }

    const validBorders = composite.getCompositionBorders()
      .map(border => this.boundsToRect(border.bounds))
      .filter(rect => rect.width > 0 && rect.height > 0)

    overlayGroup
      .selectAll('rect.composition-border')
      .data(validBorders)
      .join('rect')
      .attr('x', d => d.x)
      .attr('y', d => d.y)
      .attr('width', d => d.width)
      .attr('height', d => d.height)

      .call(sel => this.compositionBorderStyle(sel))

    this.renderInsetOutlines(overlayGroup, composite)
  }

  // On each map, a dotted outline shows the place of the zones that enlarge a part of it
  private static renderInsetOutlines(overlayGroup: Selection<any, any, any, any>, composite: CompositeView): void {
    const entries = composite.getAllSubProjectionData().map(({ territoryCode, bounds, projection }) => ({ code: territoryCode, bounds, projection }))
    const outlines = entries.flatMap((host) => {
      const path = geoPath(host.projection)
      return entries.flatMap(zone => isInsetOf(zone, host) ? path(boxOutline(zone.bounds!)) ?? [] : [])
    })

    overlayGroup
      .selectAll('path.inset-outline')
      .data(outlines)
      .join('path')
      .attr('d', outline => outline)
      .call(sel => this.compositionBorderStyle(sel))
      .attr('class', 'inset-outline')
      .attr('stroke-dasharray', '3 2')
  }

  private static renderMapLimits(
    overlayGroup: Selection<any, any, any, any>,
    bounds: Rect,
  ): void {
    overlayGroup
      .append('rect')
      .attr('x', bounds.x)
      .attr('y', bounds.y)
      .attr('width', bounds.width)
      .attr('height', bounds.height)
      .attr('class', 'map-limits')
      .attr('stroke', 'var(--color-neutral)')
      .style('fill', 'none')
      .style('stroke-width', 2)
  }
}
