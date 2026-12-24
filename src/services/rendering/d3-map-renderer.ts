import type { Selection } from 'd3'
import type { GeoPath, GeoProjection } from 'd3-geo'
import { select } from 'd3'
import { geoPath } from 'd3-geo'
import { getNeighborFill, getNeighborStroke, getTerritoryFillColor, getTerritoryStrokeColor } from '@/utils/color-utils'
import { logger } from '@/utils/logger'

const debug = logger.render.cartographer

export type TerritoryTitle = (code: string, name: string) => string

export const TERRITORY_STROKE_WIDTH = 1
const HOVERED_STROKE_WIDTH = 2.5

/** The lines of the borders of a group of territories, each border once */
export type TerritoryBorders = (codes: readonly string[]) => GeoJSON.MultiLineString

export interface TerritoryRenderOptions {
  enableTooltips?: boolean
  // Without fill, over a basemap, a territory keeps its whole surface for the pointer and shows the hover on its outline
  fillTerritories?: boolean
  titleOf?: TerritoryTitle
  onHover?: (feature: GeoJSON.Feature | null, event: MouseEvent) => void
  onClick?: (feature: GeoJSON.Feature, event: MouseEvent) => void
}

/** The paths of an entry of a composite: the d of each territory of the layer through its sub-projection, empty outside its frame or when another entry draws it, of their borders, and of the borders of the territories claimed by several states */
export interface EntryPaths {
  territories: string[]
  borders: string
  claimedBorders: string
}

/** An entry of a composite: its code, and its paths */
export interface EntryDrawing {
  code: string
  paths: EntryPaths
}

/** The neighbor countries through the sub-projection of an entry of a composite: its code, and the d of each country, empty outside its frame */
export interface EntryNeighbors {
  code: string
  paths: readonly string[]
}

function isClaimed(feature: GeoJSON.Feature): boolean {
  return feature.properties?.claimed === true
}

export class D3MapRenderer {
  static createSvgElement(
    width: number,
    height: number,
  ): SVGSVGElement {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('width', String(width))
    svg.setAttribute('height', String(height))
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`)

    debug('Created standalone SVG: %dx%d', width, height)
    return svg
  }

  // Each territory of the layer through the sub-projection of an entry, which clips it to its frame, and the borders of the territories drawn
  static entryPaths(geoData: GeoJSON.FeatureCollection, projection: GeoProjection, bordersOf?: TerritoryBorders): EntryPaths {
    const path = geoPath(projection)
    const territories = geoData.features.map(feature => path(feature) || '')
    const drawn = geoData.features.filter((_, index) => territories[index])
    return {
      territories,
      borders: this.bordersPath(path, drawn.filter(feature => !isClaimed(feature)), bordersOf),
      claimedBorders: this.bordersPath(path, drawn.filter(isClaimed), bordersOf),
    }
  }

  // One group per entry, in the order of the entries, and an entry drawn later covers the fills and borders of the previous ones
  static renderEntries(
    svg: SVGSVGElement,
    geoData: GeoJSON.FeatureCollection,
    entries: readonly EntryDrawing[],
    options: TerritoryRenderOptions = {},
  ): void {
    for (const { code, paths } of entries) {
      const drawn = geoData.features.flatMap((feature, index) => {
        const d = paths.territories[index]
        return d ? [{ feature, d }] : []
      })
      const group = select(svg).append('g').attr('class', 'entry').attr('data-entry', code)
      this.drawTerritories(group, drawn, paths, options, code)
    }
    debug('Rendered %d territories through %d entries', geoData.features.length, entries.length)
  }

  // Each geometry of a neighbor country through the sub-projection of an entry, which clips it to its frame, and an empty path for each null geometry
  static neighborPaths(geometries: readonly (GeoJSON.Geometry | null)[], projection: GeoProjection): string[] {
    const path = geoPath(projection)
    return geometries.map(geometry => (geometry && path(geometry)) || '')
  }

  // The neighbor countries of each entry in one group, which the pointer ignores, drawn before the groups of the entries and so under all the territories
  static renderNeighbors(svg: SVGSVGElement, entries: readonly EntryNeighbors[]): void {
    const fill = getNeighborFill()
    const stroke = getNeighborStroke()
    const layer = select(svg).append('g').attr('class', 'world-layer').attr('pointer-events', 'none')
    for (const { code, paths } of entries) {
      layer
        .append('g')
        .attr('class', 'world')
        .attr('data-entry', code)
        .selectAll('path')
        .data(paths.filter(d => d))
        .join('path')
        .attr('d', d => d)
        .attr('fill', fill.color)
        .attr('fill-opacity', fill.opacity)
        .attr('stroke', stroke.color)
        .attr('stroke-opacity', stroke.opacity)
        .attr('stroke-width', stroke.width)
    }
    debug('Rendered the neighbor countries through %d entries', entries.length)
  }

  // The borders of the territories through a path, or an empty string without territory
  private static bordersPath(path: GeoPath, features: readonly GeoJSON.Feature[], bordersOf?: TerritoryBorders): string {
    if (features.length === 0) {
      return ''
    }
    return path(bordersOf
      ? bordersOf(features.map(feature => feature.properties?.code))
      : { type: 'GeometryCollection', geometries: features.map(feature => feature.geometry) }) || ''
  }

  private static drawTerritories<Parent extends SVGElement>(
    parent: Selection<Parent, unknown, null, undefined>,
    drawn: { feature: GeoJSON.Feature, d: string }[],
    { borders, claimedBorders }: Pick<EntryPaths, 'borders' | 'claimedBorders'>,
    options: TerritoryRenderOptions,
    entry?: string,
  ): void {
    const {
      enableTooltips = true,
      fillTerritories = true,
      titleOf = (_code: string, name: string) => name,
      onHover,
      onClick,
    } = options
    const features = drawn.map(({ feature }) => feature)
    const pathOf = new Map(drawn.map(({ feature, d }) => [feature, d]))

    const paths = parent
      .append('g')
      .attr('class', 'territories')
      .selectAll<SVGPathElement, GeoJSON.Feature>('path')
      .data(features)
      .join('path')
      .attr('d', d => pathOf.get(d)!)
      .attr('fill', d => fillTerritories ? getTerritoryFillColor(isClaimed(d)) : 'transparent')
      .attr('pointer-events', fillTerritories ? null : 'all')
      .attr('stroke', d => getTerritoryStrokeColor(isClaimed(d)))
      .attr('stroke-width', 0)
      .attr('data-territory', d => d.properties?.code || d.properties?.INSEE_DEP || '')
      .attr('data-entry', entry ?? null)

    // The borders of the territories, drawn once over them
    parent
      .append('g')
      .attr('class', 'borders')
      .attr('pointer-events', 'none')
      .selectAll('path')
      .data([{ d: borders, claimed: false }, { d: claimedBorders, claimed: true }].filter(({ d }) => d))
      .join('path')
      .attr('d', ({ d }) => d)
      .attr('fill', 'none')
      .attr('stroke', ({ claimed }) => getTerritoryStrokeColor(claimed))
      .attr('stroke-width', TERRITORY_STROKE_WIDTH)

    if (enableTooltips) {
      paths.append('title')
        .text((d) => {
          const code = d.properties?.code ?? ''
          return titleOf(code, d.properties?.name || code)
        })
    }

    paths
      .on('mouseenter', (event: MouseEvent, d: GeoJSON.Feature) => {
        select(event.currentTarget as SVGPathElement).attr(fillTerritories ? 'opacity' : 'stroke-width', fillTerritories ? 0.8 : HOVERED_STROKE_WIDTH)
        if (onHover) {
          onHover(d, event)
        }
      })
      .on('mouseleave', (event: MouseEvent) => {
        select(event.currentTarget as SVGPathElement).attr(fillTerritories ? 'opacity' : 'stroke-width', fillTerritories ? 1 : 0)
        if (onHover) {
          onHover(null, event)
        }
      })

    if (onClick) {
      paths.on('click', (event: MouseEvent, d: GeoJSON.Feature) => {
        onClick(d, event)
      })
    }
  }
}
