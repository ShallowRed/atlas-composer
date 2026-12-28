import type { AtlasFrame } from './index'
import type { CanvasRect, CanvasSize } from '@/core/positioning'
import { rectsOverlap } from '@/core/positioning'
import { isNarrow, middleOf } from './index'

type LabelAnchor = 'start' | 'middle' | 'end'

interface Spot {
  x: number
  // The top of the label
  y: number
  anchor: LabelAnchor
  // From the edge of a mark to a label that stands away from it
  leader?: [number, number, number, number]
}

export interface LabelText {
  // The name, on one or several lines
  lines: string[]
  detail: string
  // The length of a scale bar before the detail
  barLength?: number
  // The width kept for the details that the label shows in turn, so that it stays where it is
  detailRoom?: number
  isSmall?: boolean
}

export interface PlacedLabel extends LabelText, Spot {
  rect: CanvasRect
  // The edges of the scale bar and of its text
  bar?: { left: number, right: number, textLeft: number }
}

export interface LabelRequest extends LabelText {
  code: string
  size: CanvasSize
  spots: Spot[]
}

const LINE_HEIGHT = 14
const EDGE = 4

export function labelSize({ lines, detail, isSmall, detailRoom }: LabelText, textWidth: (text: string, kind: 'name' | 'small' | 'detail') => number): CanvasSize {
  return {
    width: Math.max(detailRoom ?? (detail ? textWidth(detail, 'detail') : 0), ...lines.map(line => textWidth(line, isSmall ? 'small' : 'name'))),
    height: LINE_HEIGHT * (lines.length + (detail || detailRoom ? 1 : 0)) + 3,
  }
}

const BAR_GAP = 6

export function barAt({ x, anchor }: Spot, barLength: number, textWidth: number): PlacedLabel['bar'] {
  const width = barLength + BAR_GAP + textWidth
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
  return { left, right: left + barLength, textLeft: left + barLength + BAR_GAP }
}

function rectOf({ x, y, anchor }: Spot, { width, height }: CanvasSize): CanvasRect {
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2
  return { left, top: y, right: left + width, bottom: y + height }
}

// Each label at its first spot that stays on the stage and covers neither a label nor what another one names, or null
export function placeLabels(requests: readonly LabelRequest[], obstacles: readonly { code: string, rect: CanvasRect }[], stage: CanvasSize): (PlacedLabel | null)[] {
  const taken: CanvasRect[] = []
  return requests.map(({ code, size, spots, ...text }) => {
    for (const spot of spots) {
      const rect = rectOf(spot, size)
      const isOnStage = rect.left >= EDGE && rect.right <= stage.width - EDGE && rect.top >= 3 && rect.bottom <= stage.height - 3
      if (isOnStage && !taken.some(other => rectsOverlap(other, rect, 3)) && !obstacles.some(other => other.code !== code && rectsOverlap(other.rect, rect, 1))) {
        taken.push(rect)
        return { ...text, rect, ...spot }
      }
    }
    return null
  })
}

// Around the frame of the map: outside it first, then in the frame, then over the map
export function frameLabelSpots(frame: AtlasFrame, rect: CanvasRect, size: CanvasSize, map: CanvasRect, options: { crowdedMap: CanvasRect | null, isUniform: boolean }): Spot[] {
  const { left, top, right, bottom } = rect
  if (frame.isMain) {
    return [
      { x: right - 8, y: bottom - size.height - 4, anchor: 'end' },
      { x: left + 8, y: bottom - size.height - 4, anchor: 'start' },
      { x: left + 8, y: top + 6, anchor: 'start' },
    ]
  }
  const [x, middle] = middleOf(rect)
  const y = middle - size.height / 2
  const isRight = x > (map.left + map.right) / 2
  const before: Spot = { x: left - 8, y, anchor: 'end' }
  const after: Spot = { x: right + 8, y, anchor: 'start' }
  const [outer, inner] = isRight ? [after, before] : [before, after]
  const shift = size.height / 2 + 3
  // Small insets one above the other leave no room for two names side by side with them
  const sides = [outer, { ...outer, y: y + shift }, { ...outer, y: y - shift }, inner]
  const above: Spot = { x, y: top - size.height - 3, anchor: 'middle' }
  const below: Spot = { x, y: bottom + 3, anchor: 'middle' }
  if (options.isUniform) {
    return [above, below, ...sides]
  }

  // An inset laid over a map full of territories, near its edge, has its name beyond this edge
  const { crowdedMap } = options
  const beyond: Spot[] = crowdedMap && (isRight ? map.right - right : left - map.left) < 90
    ? [isRight ? { ...after, x: crowdedMap.right + 8 } : { ...before, x: crowdedMap.left - 8 }]
    : []
  const isRoomy = right - left > size.width + 8 && bottom - top > size.height + 24
  const inside: Spot[] = isRoomy ? [{ x: left + 5, y: top + 3, anchor: 'start' }] : []
  const isLarge = right - left > 140 && bottom - top > 130
  return [...beyond, ...isLarge ? inside : [], ...sides, ...inside, below, above]
}

// Under the shape, or in it when it is large
export function shapeLabelSpots(rect: CanvasRect, size: CanvasSize, kind: 'plain' | 'large' | 'archipelago', anchor: [number, number] | null = null): Spot[] {
  const [x, middle] = middleOf(rect)
  const y = middle - size.height / 2
  const centered: Spot = { x, y, anchor: 'middle' }
  const first: Record<typeof kind, Spot[]> = {
    plain: [],
    large: [...anchor ? [{ x: anchor[0], y: anchor[1] - size.height / 2, anchor: 'middle' as const }] : [], centered],
    archipelago: [{ ...centered, y: rect.bottom - size.height - 6 }, { ...centered, y: rect.bottom - size.height * 2 }, centered],
  }
  return [
    ...first[kind],
    { x, y: rect.bottom + 4, anchor: 'middle' },
    { x: rect.right + 6, y, anchor: 'start' },
    { x: rect.left - 6, y, anchor: 'end' },
    { x, y: rect.top - size.height - 4, anchor: 'middle' },
  ]
}

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.8, 0.7], [-0.8, 0.7], [0.8, -0.7], [-0.8, -0.7]] as const

// Around a mark of the map of the world, farther and farther, with a line back to the mark
export function markLabelSpots([x, y]: [number, number], size: CanvasSize, stage: CanvasSize): Spot[] {
  const distances = isNarrow(stage) ? [9, 26] : [9, 26, 46, 70, 96]
  return distances.flatMap(distance => DIRECTIONS.map(([dx, dy]): Spot => ({
    x: x + dx * distance,
    y: y + dy * (distance + size.height / 2) - size.height / 2,
    anchor: dx > 0 ? 'start' : dx < 0 ? 'end' : 'middle',
    ...distance > distances[0]! && { leader: [x + dx * 6, y + dy * 6, x + dx * (distance - 2), y + dy * (distance - 2)] },
  })))
}

// A long name on two lines of similar lengths
export function splitName(name: string): string[] {
  const cuts = [...name.matchAll(/[ -]/g)].map(({ index }) => index + 1)
  const [cut] = cuts.sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))
  return cut === undefined ? [name] : [name.slice(0, cut).trim(), name.slice(cut)]
}
