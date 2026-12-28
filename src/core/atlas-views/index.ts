import type { CanvasRect, CanvasSize } from '@/core/positioning'
import { rectsOverlap } from '@/core/positioning'

type Point = [number, number]

// The three views of an atlas: as its map draws it, at one scale, and on the map of the world
export const ATLAS_VIEWS = ['map', 'scale', 'place'] as const
export type AtlasViewId = typeof ATLAS_VIEWS[number]

export interface DrawnTerritory {
  code: string
  path: string
  rect: CanvasRect
  claimed: boolean
  // Its centroid, when it is on its land
  anchor: Point | null
  // The part of its box that its land fills
  fill: number
}

// A frame of the map with what it draws, in units of the canvas
export interface AtlasFrame {
  key: string
  rect: CanvasRect
  territories: DrawnTerritory[]
  // The box of its territories
  content: CanvasRect
  // The largest territory, whose scale and center stand for the frame
  leadCode: string
  // Relative to the largest frame
  scale: number
  pixelsPerKm: number
  center: Point
  place: Point
  isMain: boolean
  // Holds too many territories to name each of them
  isCrowded: boolean
  // The frame that this inset enlarges a part of, and the center of this part there
  enlarges: { key: string, center: Point } | null
  // The ground of an archipelago, whose islands fill little of their extent
  ground: string | null
}

// Where a view puts the drawing of a frame on the stage: scaled from the origin of the canvas, then moved
export interface Placement {
  scale: number
  x: number
  y: number
  opacity: number
}

const NARROW_STAGE = 640
const NAMED_STAGE = 800
const SAME_SCALE_TOLERANCE = 0.08
const FRAME_LABEL_ROOM = 166
const PACKING_STEPS = 16
const PACKING_TURNS = 7

export const isNarrow = ({ width }: CanvasSize): boolean => width <= NARROW_STAGE
const isSameScale = (scale: number): boolean => Math.abs(scale - 1) < SAME_SCALE_TOLERANCE

export function placePoint([px, py]: Point, { scale, x, y }: Placement): Point {
  return [px * scale + x, py * scale + y]
}

export function unionOf(rects: readonly CanvasRect[]): CanvasRect {
  return {
    left: Math.min(...rects.map(({ left }) => left)),
    top: Math.min(...rects.map(({ top }) => top)),
    right: Math.max(...rects.map(({ right }) => right)),
    bottom: Math.max(...rects.map(({ bottom }) => bottom)),
  }
}

export const middleOf = ({ left, top, right, bottom }: CanvasRect): Point => [(left + right) / 2, (top + bottom) / 2]
export function placeRect(rect: CanvasRect, { scale, x, y }: Placement): CanvasRect {
  return {
    left: rect.left * scale + x,
    top: rect.top * scale + y,
    right: rect.right * scale + x,
    bottom: rect.bottom * scale + y,
  }
}

// The insets of a map, when they all have the same scale, different from the one of the map
export function sharedInsetScale(frames: readonly AtlasFrame[]): number | null {
  const insets = frames.filter(({ isMain, isCrowded }) => !isMain && !isCrowded)
  const [first] = insets
  return first && insets.length > 3 && !isSameScale(first.scale) && insets.every(({ scale }) => Math.abs(scale / first.scale - 1) < 0.05)
    ? first.scale
    : null
}

const hasOneScale = (frames: readonly AtlasFrame[]): boolean => frames.every(({ scale }) => isSameScale(scale))

function fitRect(rect: CanvasRect, stage: CanvasSize, marginX: number, marginY: number): Placement {
  const scale = Math.min((stage.width - 2 * marginX) / (rect.right - rect.left), (stage.height - 2 * marginY) / (rect.bottom - rect.top))
  const [x, y] = middleOf(rect)
  return { scale, x: stage.width / 2 - x * scale, y: stage.height / 2 - y * scale, opacity: 1 }
}

// The names of the insets stand beside the map, unless a shared scale leaves them alone above and below their frames
function hasNamesBeside(frames: readonly AtlasFrame[]): boolean {
  const reference = frames.find(({ isMain }) => isMain)
  return reference !== undefined && sharedInsetScale(frames) === null
    && (reference.isCrowded || frames.some(({ rect }) => rect.right <= reference.rect.left + 1 || rect.left >= reference.rect.right - 1))
}

// On a stage without room for the names, the map takes all of it and names its insets when the reader points at them
export function isMapNamed(frames: readonly AtlasFrame[], stage: CanvasSize): boolean {
  return !isNarrow(stage) && (stage.width >= NAMED_STAGE || !hasNamesBeside(frames))
}

export function mapPlacement(frames: readonly AtlasFrame[], stage: CanvasSize): Placement {
  const margin = isNarrow(stage) ? 10 : 22
  const isNamed = isMapNamed(frames, stage)
  return fitRect(
    unionOf(frames.map(({ rect }) => rect)),
    stage,
    isNamed && hasNamesBeside(frames) ? FRAME_LABEL_ROOM : margin,
    isNamed && sharedInsetScale(frames) !== null ? 40 : margin,
  )
}

interface PackedFrame {
  frame: AtlasFrame
  rect: CanvasRect
}

// Puts each frame at the free place that keeps the drawing small and the frame close to where the map has it
function packFrames(frames: readonly AtlasFrame[], stage: CanvasSize, zoom: number, labelSize: (frame: AtlasFrame, scale: number) => CanvasSize): PackedFrame[] {
  const diagonal = Math.hypot(stage.width, stage.height)
  const boxes = frames.map((frame) => {
    const { content } = frame
    const scale = zoom / frame.scale
    const label = labelSize(frame, scale)
    return {
      frame,
      width: Math.max((content.right - content.left) * scale, label.width) + 14,
      height: (content.bottom - content.top) * scale + label.height + 12,
      home: middleOf(content).map(value => value * zoom) as Point,
    }
  }).sort((a, b) => b.width * b.height - a.width * a.height)

  const packed: PackedFrame[] = []
  for (const { frame, width, height, home } of boxes) {
    let best: { cost: number, rect: CanvasRect } | null = null
    const bounds = packed.length > 0 ? unionOf(packed.map(({ rect }) => rect)) : null
    const tryAt = (x: number, y: number) => {
      const rect = { left: x - width / 2, top: y - height / 2, right: x + width / 2, bottom: y + height / 2 }
      if (packed.some(other => rectsOverlap(other.rect, rect))) {
        return
      }
      const all = bounds ? unionOf([bounds, rect]) : rect
      const cost = Math.max((all.right - all.left) / stage.width, (all.bottom - all.top) / stage.height) * 3
        + Math.hypot(x - home[0], y - home[1]) / diagonal
      if (!best || cost < best.cost) {
        best = { cost, rect }
      }
    }
    tryAt(...home)
    for (const { rect: { left, top, right, bottom } } of packed) {
      for (let step = 0; step <= PACKING_STEPS; step++) {
        const x = left - width / 2 + (right - left + width) * step / PACKING_STEPS
        const y = top - height / 2 + (bottom - top + height) * step / PACKING_STEPS
        tryAt(left - width / 2 - 0.1, y)
        tryAt(right + width / 2 + 0.1, y)
        tryAt(x, top - height / 2 - 0.1)
        tryAt(x, bottom + height / 2 + 0.1)
      }
    }
    packed.push({ frame, rect: best!.rect })
  }
  return packed
}

// The largest zoom whose packing fits the stage: the names keep their size, so that the packing changes with the zoom
function largestPacking(frames: readonly AtlasFrame[], stage: CanvasSize, startZoom: number, labelSize: (frame: AtlasFrame, scale: number) => CanvasSize) {
  let zoom = startZoom
  let best: { zoom: number, packed: PackedFrame[], fits: boolean } | null = null
  for (let turn = 0; turn < PACKING_TURNS; turn++) {
    const packed = packFrames(frames, stage, zoom, labelSize)
    const { left, top, right, bottom } = unionOf(packed.map(({ rect }) => rect))
    const fit = Math.min((stage.width - 24) / (right - left), (stage.height - 20) / (bottom - top))
    const fits = fit >= 0.985
    // Without any packing that fits, the smallest one overflows the least
    if (!best || (fits ? !best.fits || zoom > best.zoom : !best.fits && zoom < best.zoom)) {
      best = { zoom, packed, fits }
    }
    if (Math.abs(fit - 1) < 0.015) {
      break
    }
    zoom *= fit > 1 ? Math.min(fit, 1.6) : fit * 0.99
  }
  return best!
}

// Every frame at one scale. An inset that enlarges a part of the map shrinks into this part
export function sameScalePlacements(frames: readonly AtlasFrame[], stage: CanvasSize, labelSize: (frame: AtlasFrame, scale: number) => CanvasSize): Map<string, Placement> {
  const onMap = mapPlacement(frames, stage)
  if (hasOneScale(frames)) {
    // Projections of different kinds leave a few percents between the frames: each one resizes where it is
    return new Map(frames.map(({ key, scale: ratio, content }) => {
      const [x, y] = middleOf(content)
      const scale = onMap.scale / ratio
      return [key, { scale, x: x * onMap.scale + onMap.x - x * scale, y: y * onMap.scale + onMap.y - y * scale, opacity: 1 }]
    }))
  }

  const placements = new Map<string, Placement>()
  const whole = frames.filter(({ enlarges }) => !enlarges)
  let zoom: number
  if (whole.length === 1) {
    const margin = isNarrow(stage) ? 12 : 30
    const placement = fitRect(whole[0]!.content, stage, margin, margin)
    zoom = placement.scale * whole[0]!.scale
    placements.set(whole[0]!.key, placement)
  }
  else {
    const packing = largestPacking(whole, stage, onMap.scale, labelSize)
    zoom = packing.zoom
    const [middleX, middleY] = middleOf(unionOf(packing.packed.map(({ rect }) => rect)))
    for (const { frame, rect } of packing.packed) {
      const scale = zoom / frame.scale
      placements.set(frame.key, {
        scale,
        x: (rect.left + rect.right) / 2 + stage.width / 2 - middleX - middleOf(frame.content)[0] * scale,
        y: rect.top + 6 + stage.height / 2 - middleY - frame.content.top * scale,
        opacity: 1,
      })
    }
  }

  for (const { key, enlarges, scale: inset, center: [x, y] } of frames) {
    const home = enlarges && placements.get(enlarges.key)
    if (home) {
      const scale = zoom / inset
      placements.set(key, { scale, x: home.x + enlarges.center[0] * home.scale - x * scale, y: home.y + enlarges.center[1] * home.scale - y * scale, opacity: 0 })
    }
  }
  return placements
}

function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share
}

// A drawing on its way from a place to another: its center goes straight and its size changes at a steady rate
export function mixPlacements(from: Placement, to: Placement, [x, y]: Point, share: number, opacityShare: number): Placement {
  const scale = Math.exp(mix(Math.log(from.scale), Math.log(to.scale), share))
  return {
    scale,
    x: mix(x * from.scale + from.x, x * to.scale + to.x, share) - x * scale,
    y: mix(y * from.scale + from.y, y * to.scale + to.y, share) - y * scale,
    opacity: mix(from.opacity, to.opacity, opacityShare),
  }
}

// The outline around points, each once
export function hullOf(points: readonly Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: readonly Point[]) => {
    const chain: Point[] = []
    for (const point of list) {
      while (chain.length > 1) {
        const [[x0, y0], [x1, y1]] = chain.slice(-2) as [Point, Point]
        if ((x1 - x0) * (point[1] - y0) - (y1 - y0) * (point[0] - x0) > 0) {
          break
        }
        chain.pop()
      }
      chain.push(point)
    }
    return chain.slice(0, -1)
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

// Beside what it describes, on a free side of the stage, or over it when no side has room
export function placeCard(target: CanvasRect, card: CanvasSize, stage: CanvasSize): { left: number, top: number } {
  const margin = 6
  const gap = 10
  const within = (value: number, room: number) => Math.max(margin, Math.min(room - margin, value))
  const [x, y] = middleOf(target)
  const left = within(x - card.width / 2, stage.width - card.width)
  const top = within(y - card.height / 2, stage.height - card.height)
  const sides = [
    { left: target.right + gap, top },
    { left: target.left - card.width - gap, top },
    { left, top: target.bottom + gap },
    { left, top: target.top - card.height - gap },
  ]
  return sides.find(side => side.left >= margin && side.top >= margin && side.left + card.width <= stage.width - margin && side.top + card.height <= stage.height - margin)
    ?? { left, top: y > stage.height / 2 ? margin : stage.height - card.height - margin }
}

const REACH = 16

// The closest target around a point, so that a finger or a pointer finds the smallest islands
export function nearestTarget<T extends { rect: CanvasRect }>(targets: readonly T[], [x, y]: Point): T | undefined {
  const [nearest] = targets
    .map(target => ({
      target,
      distance: Math.hypot(Math.max(target.rect.left - x, 0, x - target.rect.right), Math.max(target.rect.top - y, 0, y - target.rect.bottom)),
    }))
    .filter(({ distance }) => distance < REACH)
    .sort((a, b) => a.distance - b.distance)
  return nearest?.target
}
