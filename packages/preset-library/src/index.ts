import type { CompositeProjectionConfig } from '@atlas-composer/specification'

import type { AtlasRegistry, PresetDefinition } from '../../../types/atlas-registry'
import type { AtlasMetadata, PresetCatalog, PresetFilterOptions, PresetMetadata, PresetRegion, PresetType } from './types.js'
import registry from '../../../configs/atlas-registry.json'
import { version } from '../package.json'
import { PRESET_TYPES } from './types.js'

export { hasArea, rewindToRfc7946 } from './rewind.js'
export { buildTerritories, createNaturalEarthSource, RULES_RESOLUTION, TerritoryBuildError } from './territories.js'
export type {
  AreaGeometry,
  AtlasTerritoriesInput,
  BuiltTerritories,
  ByCodeSource,
  CutInput,
  FeatureInput,
  FeaturesInput,
  I18NInput,
  LeftOutPolygon,
  MultiPolygonGeometry,
  NaturalEarthResolution,
  NaturalEarthSource,
  PolygonGeometry,
  Position,
  Ring,
  SourceFeature,
  TerritoryBuildIssues,
  TerritoryFeature,
  TerritoryInput,
  TerritorySource,
} from './territories.js'
export type { AtlasMetadata, PresetCatalog, PresetEntry, PresetFilterOptions, PresetMetadata, PresetRegion, PresetType } from './types.js'

const { atlases } = registry as AtlasRegistry

function english(label: PresetDefinition['name']): string {
  return typeof label === 'string' ? label : label.en
}

function toPresetType(type: string): PresetType {
  const presetType = PRESET_TYPES.find(known => known === type)
  if (!presetType) {
    throw new Error(`Unknown preset type "${type}"`)
  }
  return presetType
}

export const catalog: PresetCatalog = {
  version,
  atlases: Object.fromEntries(atlases.map((atlas): [string, AtlasMetadata] => [atlas.id, {
    id: atlas.id,
    name: english(atlas.name),
    group: atlas.group,
    path: `atlases/${atlas.id}.json`,
  }])),
  presets: Object.fromEntries(atlases.flatMap(atlas => (atlas.presets ?? []).map((preset): [string, PresetMetadata] => [preset.id, {
    id: preset.id,
    name: english(preset.name),
    description: preset.description && english(preset.description),
    notes: (preset.notes ?? []).map(english),
    atlasId: atlas.id,
    type: toPresetType(preset.type),
    region: atlas.id,
    revision: preset.revisions.length,
    revisedOn: preset.revisions.at(-1)!.date,
    tags: preset.isDefault ? ['default'] : [],
  }]))),
}

const currentIds = new Map(atlases.flatMap(atlas => (atlas.presets ?? []).flatMap(({ id, formerIds = [] }) =>
  [id, ...formerIds].map((published): [string, string] => [published, id]))))

export function getAllPresets(): PresetMetadata[] {
  return Object.values(catalog.presets)
}

/** Metadata of a preset, by its identifier or by one of those it was published under before */
export function getPresetMetadata(id: string): PresetMetadata | undefined {
  const currentId = currentIds.get(id)
  return currentId === undefined ? undefined : catalog.presets[currentId]
}

export function listPresets(options: PresetFilterOptions = {}): PresetMetadata[] {
  let results = getAllPresets()

  if (options.atlasId) {
    results = results.filter(p => p.atlasId === options.atlasId)
  }

  if (options.type) {
    results = results.filter(p => p.type === options.type)
  }

  if (options.region) {
    results = results.filter(p => p.region === options.region)
  }

  if (options.tags && options.tags.length > 0) {
    results = results.filter(p =>
      p.tags?.some(tag => options.tags!.includes(tag)),
    )
  }

  return results
}

export function getPresetsForAtlas(atlasId: string): PresetMetadata[] {
  return listPresets({ atlasId })
}

export function getDefaultPreset(atlasId: string): PresetMetadata | undefined {
  const presets = getPresetsForAtlas(atlasId)
  return presets.find(p => p.tags?.includes('default')) || presets[0]
}

export async function getPreset(id: string): Promise<CompositeProjectionConfig | undefined> {
  const metadata = getPresetMetadata(id)
  if (!metadata) {
    return undefined
  }

  try {
    const module = await import(`../../../configs/presets/${metadata.atlasId}/${metadata.id}.json`)
    return module.default as CompositeProjectionConfig
  }
  catch {
    console.error(`Failed to load preset "${id}" from ${getPresetPath(id)}`)
    return undefined
  }
}

export function getPresetPath(id: string): string | undefined {
  const metadata = getPresetMetadata(id)
  return metadata && `${metadata.atlasId}/${metadata.id}.json`
}

export function listAtlases(): string[] {
  return Object.keys(catalog.atlases).sort()
}

export function listRegions(): PresetRegion[] {
  return Object.keys(catalog.atlases)
}

export function listTypes(): PresetType[] {
  return [...PRESET_TYPES]
}
