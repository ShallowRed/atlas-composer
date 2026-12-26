import type { GeoProjection, Selection } from 'd3'
import type { CanvasRect } from '@/core/positioning'
import type { ScaleBar } from '@/core/view'
import type { CompositeView } from '@/services/projection/composite-projection'
import { geoDistance, select } from 'd3'
import { framesOfTerritories, rectsOverlap, visiblePart } from '@/core/positioning'
import { scaleBarFor } from '@/core/view'

const EARTH_RADIUS_KM = 6371
// Between the territories of a shared frame, the scales that one bar can stand for
const SCALE_TOLERANCE = 0.01
const NAME_MAX_LINES = 2
// Sizes over the size of the font
const DETAIL_SIZE = 0.85
const LINE_HEIGHT = 1.25
const PADDING = 0.5
const BAR_MAX_LENGTH = 8
// Over the width of the frame
const BAR_MAX_SHARE = 0.4
const BAR_MIN_LENGTH = 1.5
const HALO_WIDTH = 0.3
// An exported image has no access to the web font of the page
const FONT_FAMILY = 'system-ui, sans-serif'

export interface FrameLabelConfig {
  showFrameLabels: boolean
  canvas: { width: number, height: number }
  customComposite?: CompositeView | null
  nameOf: (territoryCode: string) => string
  projectionNameOf: (territoryCode: string) => string
  formatKilometers: (kilometers: number) => string
}

type Group = Selection<SVGGElement, unknown, null, undefined>

export class FrameLabelService {
  // In a corner of each frame, the top left one first: the names of its territories, their projection and a scale bar
  static applyFrameLabels(svg: SVGSVGElement, config: FrameLabelConfig): void {
    if (!config.showFrameLabels || !config.customComposite) {
      return
    }
    const projections = new Map<string, GeoProjection>(config.customComposite.getAllSubProjectionData().map(({ territoryCode, projection }) => [territoryCode, projection]))
    const group = select(svg).append('g').attr('class', 'frame-labels').attr('font-family', FONT_FAMILY).attr('pointer-events', 'none')
    const frames = framesOfTerritories(config.customComposite.getCompositionBorders())
    frames.forEach(({ rect, territoryCodes }, index) => {
      const visible = visiblePart(rect, config.canvas)
      if (!visible) {
        return
      }
      const projectionNames = new Set(territoryCodes.map(config.projectionNameOf))
      this.drawLabel(group.append('g').attr('class', 'frame-label'), visible, {
        name: territoryCodes.map(config.nameOf).join(', '),
        projection: projectionNames.size === 1 ? [...projectionNames][0]! : null,
        kilometersPerUnit: this.sharedScale(territoryCodes.map(code => this.kilometersPerUnit(projections.get(code)!, rect))),
        // The frames follow the order of the drawing
        above: frames.slice(index + 1).map(frame => frame.rect),
      }, config)
    })
  }

  // Measured at the center of the frame, along a horizontal line
  private static kilometersPerUnit(projection: GeoProjection, { left, top, right, bottom }: CanvasRect): number {
    const [x, y] = [(left + right) / 2, (top + bottom) / 2]
    const start = projection.invert?.([x - 0.5, y])
    const end = projection.invert?.([x + 0.5, y])
    return start && end ? geoDistance(start, end) * EARTH_RADIUS_KM : Number.NaN
  }

  private static sharedScale(scales: number[]): number {
    const [first] = scales
    return scales.every(scale => Math.abs(scale / first! - 1) <= SCALE_TOLERANCE) ? first! : Number.NaN
  }

  // A frame too small for the three loses the projection, then the bar, then the name; the label takes half of the height at most.
  // A frame whose corners are all under other frames has no label
  private static drawLabel(
    group: Group,
    rect: CanvasRect,
    { name, projection, kilometersPerUnit, above }: { name: string, projection: string | null, kilometersPerUnit: number, above: CanvasRect[] },
    { canvas, formatKilometers }: FrameLabelConfig,
  ): void {
    const fontSize = Math.max(8, canvas.width / 90)
    const detailSize = fontSize * DETAIL_SIZE
    const padding = fontSize * PADDING
    const maxWidth = rect.right - rect.left - 2 * padding
    const maxHeight = (rect.bottom - rect.top) / 2 - padding
    const widthOf = (text: string, size: number, weight: number) => this.measure(group, text, size, weight)

    const nameLines = this.wrap(name, line => widthOf(line, fontSize, 600) <= maxWidth)
    let height = nameLines.length * fontSize * LINE_HEIGHT
    if (nameLines.length === 0 || height > maxHeight) {
      group.remove()
      return
    }
    const detailHeight = detailSize * LINE_HEIGHT
    const bar = height + detailHeight <= maxHeight
      ? this.barWithin(kilometersPerUnit, fontSize, maxWidth, kilometers => widthOf(formatKilometers(kilometers), detailSize, 400) + padding)
      : null
    height += bar ? detailHeight : 0
    const showsProjection = projection !== null && height + detailHeight <= maxHeight && widthOf(projection, detailSize, 400) <= maxWidth
    height += showsProjection ? detailHeight : 0
    const width = Math.max(
      ...nameLines.map(line => widthOf(line, fontSize, 600)),
      showsProjection ? widthOf(projection, detailSize, 400) : 0,
      bar ? bar.length + padding + widthOf(formatKilometers(bar.kilometers), detailSize, 400) : 0,
    )

    const [left, right] = [rect.left + padding, rect.right - padding - width]
    const [top, bottom] = [rect.top + padding, rect.bottom - padding - height]
    const corner = [[left, top], [right, top], [left, bottom], [right, bottom]]
      .find(([x, y]) => !above.some(frame => rectsOverlap({ left: x!, top: y!, right: x! + width, bottom: y! + height }, frame, padding)))
    if (!corner) {
      group.remove()
      return
    }
    const x = corner[0]!
    let y = corner[1]!
    for (const line of nameLines) {
      this.appendText(group, line, x, y + fontSize, fontSize, 600)
      y += fontSize * LINE_HEIGHT
    }
    if (showsProjection) {
      this.appendText(group, projection, x, y + detailSize, detailSize, 400)
      y += detailHeight
    }
    if (bar) {
      const tick = detailSize / 2
      const path = `M${x},${y + detailSize - tick}v${tick}h${bar.length}v${-tick}`
      const appendPath = (stroke: string, width: number) => group.append('path')
        .attr('d', path)
        .attr('fill', 'none')
        .attr('stroke', stroke)
        .attr('stroke-width', width)
      appendPath('var(--color-base-100)', fontSize * (0.1 + HALO_WIDTH))
      appendPath('var(--color-base-content)', fontSize * 0.1).attr('class', 'scale-bar')
      this.appendText(group, formatKilometers(bar.kilometers), x + bar.length + padding, y + detailSize, detailSize, 400)
    }
  }

  private static barWithin(kilometersPerUnit: number, fontSize: number, maxWidth: number, textWidthOf: (kilometers: number) => number): ScaleBar | null {
    const bar = scaleBarFor(kilometersPerUnit, Math.min(fontSize * BAR_MAX_LENGTH, maxWidth * BAR_MAX_SHARE))
    return bar && bar.length >= fontSize * BAR_MIN_LENGTH && bar.length + textWidthOf(bar.kilometers) <= maxWidth ? bar : null
  }

  // The lines of a text, cut after a space or a hyphen; none when the text does not fit
  private static wrap(text: string, fits: (line: string) => boolean): string[] {
    const lines: string[] = []
    for (const part of text.split(/(?<=[\s-])/)) {
      const line = lines.at(-1)
      if (line !== undefined && fits((line + part).trimEnd())) {
        lines[lines.length - 1] = line + part
      }
      else {
        lines.push(part)
      }
    }
    return lines.length <= NAME_MAX_LINES && lines.every(line => fits(line.trimEnd())) ? lines.map(line => line.trimEnd()) : []
  }

  private static measure(group: Group, text: string, size: number, weight: number): number {
    const node = this.appendText(group, text, 0, 0, size, weight)
    const measured = node.node()?.getComputedTextLength?.() ?? 0
    node.remove()
    return measured > 0 ? measured : text.length * size * 0.6
  }

  // The halo keeps the text readable over a basemap
  private static appendText(group: Group, text: string, x: number, y: number, size: number, weight: number) {
    return group.append('text')
      .attr('x', x)
      .attr('y', y)
      .attr('font-size', size)
      .attr('font-weight', weight)
      .attr('fill', 'var(--color-base-content)')
      .attr('stroke', 'var(--color-base-100)')
      .attr('stroke-width', size * HALO_WIDTH)
      .attr('stroke-linejoin', 'round')
      .attr('paint-order', 'stroke')
      .text(text)
  }
}
