import type { CanvasRect, EdgesBeyond, FrameHandle, HandleIndex, TerritoryShape } from '@/core/positioning'
import type { CompositeView } from '@/services/projection/composite-projection'
import { select } from 'd3'
import { rectFromCorners } from '@/core/positioning'

const SELECTION_CLASS = 'map-selection'
const HOVER_CLASS = 'map-hover'
const DRAFT_CLASS = 'map-draft'

const HANDLE_CURSORS: Record<HandleIndex, string> = {
  0: 'nwse-resize',
  1: 'nesw-resize',
  2: 'nwse-resize',
  3: 'nesw-resize',
  4: 'ns-resize',
  5: 'ew-resize',
  6: 'ns-resize',
  7: 'ew-resize',
}

// Sizes in pixels of the screen
const HANDLE_SIZE = 8
const STROKE_WIDTH = 1.5
const HOVER_STROKE_WIDTH = 1.25
const LABEL_FONT_SIZE = 11
const LABEL_PADDING = 4
const LABEL_GAP = 6
const LABEL_EDGE_MARGIN = 2

interface PlacedHandle {
  handle: FrameHandle
  x: number
  y: number
  hitLeft: number
  hitTop: number
  hitWidth: number
  hitHeight: number
}

export interface SelectionDrawing {
  visible: CanvasRect
  beyond: EdgesBeyond
  handles: FrameHandle[]
  // Size of the grabbing zone of a corner and of a side, in pixels of the screen
  cornerHitSize: number
  sideHitSize: number
  label: string
  canvas: { width: number, height: number }
  // Units of the canvas per pixel of the screen
  unit: number
  onHandlePointerDown: (event: PointerEvent, handle: HandleIndex) => void
}

export type CompositionFrames = Pick<CompositeView, 'getCompositionBorders'>

export interface TerritoryFrame {
  rect: CanvasRect
  point: [number, number]
}

export class SelectionOverlayService {
  static cursorOf(handle: HandleIndex): string {
    return HANDLE_CURSORS[handle]
  }

  // Units of the canvas per pixel of the screen
  static canvasUnitOf(svg: SVGSVGElement): number {
    const ctm = svg.getScreenCTM()
    const scale = ctm ? Math.hypot(ctm.a, ctm.b) : 0
    if (scale > 0) {
      return 1 / scale
    }
    const rect = svg.getBoundingClientRect?.()
    const viewWidth = svg.viewBox?.baseVal?.width
    if (rect && rect.width > 0 && viewWidth > 0) {
      return viewWidth / rect.width
    }
    return 1
  }

  // The point of the canvas under a point of the screen
  static canvasPointOf(svg: SVGSVGElement, clientX: number, clientY: number): [number, number] {
    const ctm = svg.getScreenCTM()
    const point = ctm ? new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse()) : { x: clientX, y: clientY }
    return [point.x, point.y]
  }

  // The box of the shapes that an entry draws for its own territory, and whether a shape holds the point of the canvas; an entry that
  // draws none, such as a traced zone, takes the rectangle of its frame as box. The groups of the territories have no transform:
  // the coordinates of their paths are those of the canvas.
  static shapeOf(svg: SVGSVGElement, code: string, [x, y]: [number, number], frameRect: CanvasRect): TerritoryShape {
    const paths = [...svg.querySelectorAll<SVGPathElement>('g.territories path[data-territory][data-entry]')]
      .filter(path => path.getAttribute('data-territory') === code && path.getAttribute('data-entry') === code && path.getAttribute('d'))
    const boxes = paths.map(path => path.getBBox())
    const rect = boxes.length > 0
      ? {
          left: Math.min(...boxes.map(box => box.x)),
          top: Math.min(...boxes.map(box => box.y)),
          right: Math.max(...boxes.map(box => box.x + box.width)),
          bottom: Math.max(...boxes.map(box => box.y + box.height)),
        }
      : frameRect
    return { territoryCode: code, rect, holdsPoint: paths.some(path => path.isPointInFill(new DOMPoint(x, y))) }
  }

  // The frame of a territory as the map shows it, and the point of the territory that its pixelClipExtent is relative to
  static frameOf(composite: CompositionFrames | null | undefined, code: string): TerritoryFrame | null {
    const border = composite?.getCompositionBorders().find(item => item.territoryCode === code)
    return border ? { rect: rectFromCorners(border.bounds), point: border.point } : null
  }

  static clearSelection(svg: SVGSVGElement): void {
    select(svg).selectAll(`.${SELECTION_CLASS}`).remove()
  }

  // The selection goes last, above the frames of the composition
  static drawSelection(svg: SVGSVGElement, drawing: SelectionDrawing): void {
    this.clearSelection(svg)
    const { visible, beyond, unit } = drawing
    const group = select(svg).append('g').attr('class', SELECTION_CLASS)

    const sides = [
      { beyond: beyond.top, points: [visible.left, visible.top, visible.right, visible.top] },
      { beyond: beyond.right, points: [visible.right, visible.top, visible.right, visible.bottom] },
      { beyond: beyond.bottom, points: [visible.left, visible.bottom, visible.right, visible.bottom] },
      { beyond: beyond.left, points: [visible.left, visible.top, visible.left, visible.bottom] },
    ]
    for (const { beyond: isBeyond, points: [x1, y1, x2, y2] } of sides) {
      group.append('line')
        .attr('x1', x1!)
        .attr('y1', y1!)
        .attr('x2', x2!)
        .attr('y2', y2!)
        .attr('stroke', 'var(--color-primary)')
        .attr('stroke-width', STROKE_WIDTH * unit)
        // A dashed side stands for an edge beyond the canvas
        .attr('stroke-dasharray', isBeyond ? `${4 * unit} ${3 * unit}` : null)
        .attr('pointer-events', 'none')
    }

    const size = HANDLE_SIZE * unit
    const placedHandles = this.placeHandles(drawing, size)

    this.drawLabel(group, drawing, placedHandles, size)

    for (const { handle, x, y, hitLeft, hitTop, hitWidth, hitHeight } of placedHandles) {
      const node = group.append('g')
        .attr('class', 'selection-handle')
        .attr('data-handle', handle.index)
        .style('cursor', HANDLE_CURSORS[handle.index])
        .style('touch-action', 'none')
        .on('pointerdown', (event: PointerEvent) => drawing.onHandlePointerDown(event, handle.index))
      node.append('rect')
        .attr('class', 'selection-handle-hit')
        .attr('x', hitLeft)
        .attr('y', hitTop)
        .attr('width', hitWidth)
        .attr('height', hitHeight)
        .attr('fill', 'transparent')
      node.append('rect')
        .attr('x', x - size / 2)
        .attr('y', y - size / 2)
        .attr('width', size)
        .attr('height', size)
        // A filled handle stands for an edge beyond the canvas
        .attr('fill', handle.beyond ? 'var(--color-primary)' : 'var(--color-base-100)')
        .attr('stroke', 'var(--color-primary)')
        .attr('stroke-width', STROKE_WIDTH * unit)
    }
  }

  private static placeHandles(drawing: SelectionDrawing, size: number): PlacedHandle[] {
    const { visible, canvas, unit } = drawing
    const { width, height } = canvas
    const frameWidth = visible.right - visible.left
    const frameHeight = visible.bottom - visible.top

    return drawing.handles.map((handle) => {
      // A handle on the edge of the canvas comes in by half its visible size
      const x = Math.min(width - size / 2, Math.max(size / 2, handle.x))
      const y = Math.min(height - size / 2, Math.max(size / 2, handle.y))
      const rawHit = (handle.index < 4 ? drawing.cornerHitSize : drawing.sideHitSize) * unit
      let hitWidth = Math.min(width, Math.max(size, rawHit))
      let hitHeight = Math.min(height, Math.max(size, rawHit))

      // Cap the perpendicular span of side handles so thin frames keep an interior drag zone
      if (handle.index === 4 || handle.index === 6) {
        hitHeight = Math.min(height, Math.max(size, Math.min(rawHit, frameHeight / 2)))
      }
      else if (handle.index === 5 || handle.index === 7) {
        hitWidth = Math.min(width, Math.max(size, Math.min(rawHit, frameWidth / 2)))
      }

      // Keep edge hit targets inside the viewBox at full size
      const hitLeft = Math.max(0, Math.min(width - hitWidth, x - hitWidth / 2))
      const hitTop = Math.max(0, Math.min(height - hitHeight, y - hitHeight / 2))

      return { handle, x, y, hitLeft, hitTop, hitWidth, hitHeight }
    })
  }

  private static measureTextWidth(textNode: SVGTextElement | null, label: string, fontSize: number): number {
    const measured = typeof textNode?.getComputedTextLength === 'function' ? textNode.getComputedTextLength() : 0
    return measured > 0 ? measured : label.length * fontSize * 0.6
  }

  // Under the frame, above it at the bottom of the canvas, or inside it clear of the handles when the frame fills the height
  private static drawLabel(
    group: ReturnType<typeof select<SVGGElement, unknown>>,
    { visible, label, canvas, unit }: SelectionDrawing,
    handles: readonly PlacedHandle[],
    handleSize: number,
  ): void {
    const fontSize = LABEL_FONT_SIZE * unit
    const padding = LABEL_PADDING * unit
    const gap = LABEL_GAP * unit
    const height = fontSize + padding * 2

    const bottomHandles = handles.filter(({ handle }) => handle.index === 2 || handle.index === 3 || handle.index === 6)
    const topHandles = handles.filter(({ handle }) => handle.index === 0 || handle.index === 1 || handle.index === 4)

    const bottomClearBelow = Math.max(visible.bottom, ...bottomHandles.map(h => Math.max(h.hitTop + h.hitHeight, h.y + handleSize / 2)))
    const bottomClearAbove = Math.min(visible.bottom, ...bottomHandles.map(h => Math.min(h.hitTop, h.y - handleSize / 2)))
    const topClearAbove = Math.min(visible.top, ...topHandles.map(h => Math.min(h.hitTop, h.y - handleSize / 2)))
    const topClearBelow = Math.max(visible.top, ...topHandles.map(h => Math.max(h.hitTop + h.hitHeight, h.y + handleSize / 2)))

    const below = bottomClearBelow + gap
    const above = topClearAbove - gap - height
    const insideBottom = bottomClearAbove - gap - height
    const insideCenter = (visible.top + visible.bottom - height) / 2

    let y: number
    if (below + height <= canvas.height) {
      y = below
    }
    else if (above >= 0) {
      y = above
    }
    else if (insideBottom >= topClearBelow + gap) {
      y = insideBottom
    }
    else {
      y = Math.max(0, Math.min(canvas.height - height, insideCenter))
    }

    const rawX = (visible.left + visible.right) / 2

    const background = group.append('rect')
      .attr('class', 'selection-label-bg')
      .attr('y', y)
      .attr('height', height)
      .attr('rx', 3 * unit)
      .attr('fill', 'var(--color-primary)')
      .attr('pointer-events', 'none')
    const text = group.append('text')
      .attr('class', 'selection-label')
      .attr('x', rawX)
      .attr('y', y + padding + fontSize * 0.85)
      .attr('text-anchor', 'middle')
      .attr('font-size', fontSize)
      .attr('fill', 'var(--color-primary-content)')
      .attr('pointer-events', 'none')
      .style('font-variant-numeric', 'tabular-nums')
      .text(label)

    const width = this.measureTextWidth(text.node(), label, fontSize) + padding * 3
    const margin = LABEL_EDGE_MARGIN * unit
    const minX = Math.min(canvas.width / 2, width / 2 + margin)
    const maxX = Math.max(canvas.width / 2, canvas.width - width / 2 - margin)
    const x = Math.min(maxX, Math.max(minX, rawX))

    text.attr('x', x)
    background.attr('x', x - width / 2).attr('width', width)
  }

  // The rectangle that the person traces, above the map
  static drawDraft(svg: SVGSVGElement, rect: CanvasRect | null, unit: number): void {
    select(svg).selectAll(`.${DRAFT_CLASS}`).remove()
    if (rect) {
      select(svg).append('rect').attr('class', DRAFT_CLASS).attr('pointer-events', 'none').attr('x', rect.left).attr('y', rect.top).attr('width', rect.right - rect.left).attr('height', rect.bottom - rect.top).attr('fill', 'var(--color-primary)').attr('fill-opacity', 0.15).attr('stroke', 'var(--color-primary)').attr('stroke-width', STROKE_WIDTH * unit)
    }
  }

  static drawHover(svg: SVGSVGElement, rect: CanvasRect | null, unit: number, label?: string | null): void {
    select(svg).selectAll(`.${HOVER_CLASS}`).remove()
    if (!rect) {
      return
    }
    // Keep hover beneath the active selection so selection handles and labels stay unobstructed
    const group = select(svg)
      .insert('g', `.${SELECTION_CLASS}`)
      .attr('class', HOVER_CLASS)
      .attr('pointer-events', 'none')

    group.append('rect')
      .attr('x', rect.left)
      .attr('y', rect.top)
      .attr('width', rect.right - rect.left)
      .attr('height', rect.bottom - rect.top)
      .attr('fill', 'none')
      .attr('stroke', 'var(--color-primary)')
      .attr('stroke-opacity', 0.55)
      .attr('stroke-width', HOVER_STROKE_WIDTH * unit)
      .attr('stroke-dasharray', `${4 * unit} ${3 * unit}`)

    if (!label) {
      return
    }

    const viewBox = svg.viewBox?.baseVal
    const canvasWidth = viewBox && viewBox.width > 0 ? viewBox.width : rect.right
    const canvasHeight = viewBox && viewBox.height > 0 ? viewBox.height : rect.bottom
    const visLeft = Math.max(0, rect.left)
    const visTop = Math.max(0, rect.top)
    const visRight = Math.min(canvasWidth, rect.right)
    const visBottom = Math.min(canvasHeight, rect.bottom)
    if (visRight <= visLeft || visBottom <= visTop) {
      return
    }

    const fontSize = LABEL_FONT_SIZE * unit
    const padding = LABEL_PADDING * unit
    const gap = 4 * unit
    const height = fontSize + padding * 2
    const margin = LABEL_EDGE_MARGIN * unit

    // Place small-inset hover names outside so they do not cover the island; larger frames show the label inside at the top
    let y: number
    if (visBottom - visTop < height + gap * 3) {
      const above = visTop - gap - height
      const below = visBottom + gap
      y = above >= margin ? above : below + height <= canvasHeight - margin ? below : Math.max(margin, visTop + gap)
    }
    else {
      y = visTop + gap
    }

    const rawX = (visLeft + visRight) / 2
    const background = group.append('rect')
      .attr('class', 'hover-label-bg')
      .attr('y', y)
      .attr('height', height)
      .attr('rx', 3 * unit)
      .attr('fill', 'var(--color-base-100)')
      .attr('fill-opacity', 0.92)
      .attr('stroke', 'var(--color-base-300)')
      .attr('stroke-width', unit)
    const text = group.append('text')
      .attr('class', 'hover-label')
      .attr('x', rawX)
      .attr('y', y + padding + fontSize * 0.85)
      .attr('text-anchor', 'middle')
      .attr('font-size', fontSize)
      .attr('fill', 'var(--color-base-content)')
      .text(label)

    const width = this.measureTextWidth(text.node(), label, fontSize) + padding * 3
    const minX = Math.min(canvasWidth / 2, width / 2 + margin)
    const maxX = Math.max(canvasWidth / 2, canvasWidth - width / 2 - margin)
    const x = Math.min(maxX, Math.max(minX, rawX))

    text.attr('x', x)
    background.attr('x', x - width / 2).attr('width', width)
  }
}
