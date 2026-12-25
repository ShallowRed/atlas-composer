import type { CompositeProjectionConfig } from '@atlas-composer/specification'

export const PRESET_TYPES = ['composite-custom'] as const

export type PresetType = typeof PRESET_TYPES[number]

export type PresetRegion = string

export interface PresetMetadata {
  id: string
  name: string
  /** What the map shows */
  description?: string
  /** Sentences that complete the description, such as the statuses of the territories */
  notes: string[]
  atlasId: string
  type: PresetType
  region: PresetRegion
  /** Number of the latest revision of the drawing, starting from 1 */
  revision: number
  /** Date of the latest revision, such as `2026-12-23` */
  revisedOn: string
  tags?: string[]
  thumbnail?: string
}

export interface PresetEntry extends PresetMetadata {
  config?: CompositeProjectionConfig
}

export interface AtlasMetadata {
  id: string
  name: string
  group: string
  /** Path of the atlas configuration in the package, such as `atlases/france.json` */
  path: string
}

export interface PresetCatalog {
  version: string
  atlases: Record<string, AtlasMetadata>
  presets: Record<string, PresetMetadata>
}

export interface PresetFilterOptions {
  atlasId?: string
  type?: PresetType
  region?: PresetRegion
  tags?: string[]
}
