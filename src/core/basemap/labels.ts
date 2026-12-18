import type { ProjectionFrame } from '@/core/frames'
import type { CanvasRect } from '@/core/positioning'
import { visibleLabels } from '@/core/frames'
import { rectsOverlap } from '@/core/positioning'

export interface PlaceLabel {
  frame: number
  x: number
  y: number
  name: string
  city: boolean
  rank: number
}

// The visible labels to draw, cities first by rank: a name whose box, which the drawing gives, overlaps a name kept is left out
export function labelsToDraw(labels: PlaceLabel[], frames: Pick<ProjectionFrame, 'extent'>[], boxOf: (label: PlaceLabel) => CanvasRect): PlaceLabel[] {
  const kept: CanvasRect[] = []
  return visibleLabels(labels, frames)
    .sort((a, b) => Number(b.city) - Number(a.city) || a.rank - b.rank)
    .filter((label) => {
      const box = boxOf(label)
      if (kept.some(other => rectsOverlap(box, other))) {
        return false
      }
      kept.push(box)
      return true
    })
}
