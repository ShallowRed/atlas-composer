import type { CompositeView } from '@/services/projection/composite-projection'
import { geoPath, select } from 'd3'
import { appliedParameters } from '@/services/rendering/cartographer-service'
import { getTerritoryStrokeColor } from '@/utils/color-utils'

interface DepartmentOverlayConfig {
  boundaries: GeoJSON.MultiLineString
  territoryCode: string
  customComposite: CompositeView
  onBasemap: boolean
}

export class DepartmentOverlayService {
  // The path of the boundaries in each entry at the last drawing, with the projection that gave it
  private paths = new Map<string, { key: string, d: string | null }>()

  /** Draws the boundaries in each entry that draws the territory, cut off at the outline of the territory */
  applyDepartments(svg: SVGSVGElement, { boundaries, territoryCode, customComposite, onBasemap }: DepartmentOverlayConfig): void {
    const paths: typeof this.paths = new Map()
    for (const { territoryCode: entry, projectionId, projection } of customComposite.getAllSubProjectionData()) {
      const outline = svg.querySelector(`path[data-territory="${territoryCode}"][data-entry="${entry}"]`)
      const layers = outline?.closest('.entry')
      if (!outline || !layers) {
        continue
      }
      const key = `${projectionId} ${appliedParameters(projection)}`
      const kept = this.paths.get(entry)
      const path = kept?.key === key ? kept : { key, d: geoPath(projection)(boundaries) }
      paths.set(entry, path)
      if (path.d) {
        this.drawBoundaries(layers, `departments-clip-${entry}`, path.d, outline.getAttribute('d'), onBasemap)
      }
    }
    this.paths = paths
  }

  private drawBoundaries(layers: Element, clipId: string, d: string, outline: string | null, onBasemap: boolean): void {
    const group = select(layers).insert('g', '.borders').attr('class', 'departments').attr('pointer-events', 'none')
    group.append('clipPath').attr('id', clipId).append('path').attr('d', outline)
    group.append('path')
      .attr('d', d)
      .attr('clip-path', `url(#${clipId})`)
      .attr('fill', 'none')
      .attr('stroke', onBasemap ? 'var(--color-base-content)' : getTerritoryStrokeColor(false))
      .attr('stroke-opacity', onBasemap ? 0.55 : 0.5)
      .attr('stroke-width', 0.6)
      .attr('stroke-linejoin', 'round')
  }
}
