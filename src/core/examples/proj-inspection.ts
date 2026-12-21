import type { ProjCommands } from './proj-commands'
import type { CompositePreviewScene, Extent } from '@/core/frames'

export interface ProjTerritoryInspection {
  code: string
  label: string
  projectionName: string
  clipExtent: Extent
  sample: [number, number] | null
  pixel: [number, number] | null
  commands: ProjCommands | null
}

export interface ProjInspection {
  scene: CompositePreviewScene
  territories: ProjTerritoryInspection[]
  unsupported: Array<{ code: string, label: string, reason: string }>
  emptyClipCodes: Array<{ code: string, label: string }>
}
