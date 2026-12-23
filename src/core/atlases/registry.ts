import type { AtlasRegistry, AtlasRegistryBehavior, AtlasRegistryEntry, I18nValue } from '#types'
import type { AtlasSpecificConfig, LoadedAtlasConfig } from '@/core/atlases/loader'
import type { AtlasConfig } from '@/types'
import type { AtlasId, PresetId } from '@/types/branded'
import atlasRegistryData from '#configs/atlas-registry.json'
import { isFreeWorld } from '@/core/atlases/utils'
import { logger } from '@/utils/logger'

const debug = logger.atlas.loader

const REGISTRY_METADATA: AtlasRegistry = atlasRegistryData as AtlasRegistry

const LOADED_CONFIGS: Map<string, LoadedAtlasConfig> = new Map()

const CONFIG_PATHS: Map<string, string> = new Map(
  REGISTRY_METADATA.atlases.map(entry => [entry.id, entry.configPath]),
)

export function resolveConfigPath(configPath: string): string {
  return configPath.replace(/^\.\//, 'configs/')
}

export function getAtlasConfigPath(atlasId: AtlasId): string | undefined {
  return CONFIG_PATHS.get(atlasId)
}

export function setLoadedConfig(atlasId: AtlasId, config: LoadedAtlasConfig): void {
  LOADED_CONFIGS.set(atlasId, config)
}

function getDefaultAtlas(): AtlasRegistryEntry {
  const defaultEntry = REGISTRY_METADATA.atlases.find(e => e.isDefault)
  if (defaultEntry) {
    return defaultEntry
  }

  debug('No default atlas defined, using first atlas')
  if (REGISTRY_METADATA.atlases.length === 0) {
    throw new Error('[Registry] No atlases defined in registry')
  }
  return REGISTRY_METADATA.atlases[0]!
}

export const DEFAULT_ATLAS = getDefaultAtlas().id as AtlasId

export function isAtlasLoaded(atlasId: string): boolean {
  return LOADED_CONFIGS.has(atlasId)
}

export function getLoadedConfig(atlasId: string): LoadedAtlasConfig {
  const loaded = LOADED_CONFIGS.get(atlasId)
  if (loaded) {
    return loaded
  }

  debug('Atlas %s not cached, falling back to %s', atlasId, DEFAULT_ATLAS)
  const fallback = LOADED_CONFIGS.get(DEFAULT_ATLAS)
  if (!fallback) {
    throw new Error(
      `[Registry] Neither '${atlasId}' nor default atlas '${DEFAULT_ATLAS}' are loaded yet`,
    )
  }
  return fallback
}

export function getAtlasConfig(atlasId: string): AtlasConfig {
  const loaded = getLoadedConfig(atlasId)
  return loaded.atlasConfig
}

export function getAtlasSpecificConfig(atlasId: string): AtlasSpecificConfig {
  const loaded = getLoadedConfig(atlasId)
  return loaded.atlasSpecificConfig
}

export function getAtlasBehavior(atlasId: string): AtlasRegistryBehavior | undefined {
  const entry = REGISTRY_METADATA.atlases.find(e => e.id === atlasId)
  return entry?.behavior
}

function getAtlasTerritories(atlasId: string) {
  const loaded = getLoadedConfig(atlasId)
  return loaded.territories
}

export function getAllTerritories(atlasId: string) {
  return getAtlasTerritories(atlasId).all
}

export interface AtlasGroup {
  id: string
  label: I18nValue
  options: Array<{
    value: string
    label: I18nValue
  }>
}

// The start selector of the editor, the gallery and the about page open the atlas of the free world by their free world entry
export function getAvailableAtlasesGrouped(): AtlasGroup[] {
  const atlasesByGroup: Record<string, AtlasRegistryEntry[]> = {}

  REGISTRY_METADATA.atlases.filter(entry => !isFreeWorld(entry.id)).forEach((entry) => {
    const groupId = entry.group
    if (!atlasesByGroup[groupId]) {
      atlasesByGroup[groupId] = []
    }
    atlasesByGroup[groupId].push(entry)
  })

  return REGISTRY_METADATA.groups
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter(group => (atlasesByGroup[group.id]?.length ?? 0) > 0)
    .map((group) => {
      const groupAtlases = atlasesByGroup[group.id]!
      return {
        id: group.id,
        label: group.label,
        options: groupAtlases
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map(entry => ({
            value: entry.id,
            label: entry.name,
          })),
      }
    })
}

export function getAtlasPresets(atlasId: string) {
  const entry = REGISTRY_METADATA.atlases.find(e => e.id === atlasId)
  return entry?.presets ?? []
}

export function getDefaultPreset(atlasId: string) {
  const presets = getAtlasPresets(atlasId)
  return presets.find(preset => preset.isDefault) ?? presets[0]
}

// A preset opens by its identifier or by one of those it was published under before
export function findPresetById(presetId: PresetId) {
  for (const entry of REGISTRY_METADATA.atlases) {
    const preset = entry.presets?.find(({ id, formerIds }) => id === presetId || formerIds?.includes(presetId))
    if (preset) {
      return { atlasId: entry.id as AtlasId, preset }
    }
  }
  return undefined
}
