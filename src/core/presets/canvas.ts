import type { CanvasSize } from '@/core/positioning'
import type { PresetId } from '@/types/branded'

// The build takes this property alone from each file, so that a page keeps the place of a map before its preset loads
const CANVASES = new Map(
  Object.entries(import.meta.glob<CanvasSize>('../../../configs/presets/*/*.json', { eager: true, import: 'canvasDimensions' }))
    .map(([path, canvas]) => [path.split('/').at(-1)!.replace('.json', ''), canvas]),
)

export function canvasOf(presetId: PresetId): CanvasSize | undefined {
  return CANVASES.get(presetId)
}
