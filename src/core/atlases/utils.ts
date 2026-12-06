import type { AtlasConfig, TerritoryConfig, ViewMode } from '@/types'
import { createAtlasId } from '@/types/branded'

// The atlas of the free world, the only atlas without catalogue, whose custom composite holds traced zones
export const FREE_WORLD_ATLAS_ID = createAtlasId('world')

export function isFreeWorld(atlasId: string, viewMode: ViewMode): boolean {
  return atlasId === FREE_WORLD_ATLAS_ID && viewMode === 'composite-custom'
}

// An atlas with a catalogue, or the free world, composes its entries in a custom composite
export function hasCustomComposite(atlasConfig: Pick<AtlasConfig, 'id'> & { compositeTerritories?: object }, viewMode: ViewMode): boolean {
  return Boolean(atlasConfig.compositeTerritories) || isFreeWorld(atlasConfig.id, viewMode)
}

export function getTerritoriesForMode(
  territories: TerritoryConfig[],
  mode: string,
  modeConfig: Record<string, any>,
): TerritoryConfig[] {
  const modeDefinition = modeConfig[mode]
  if (!modeDefinition) {
    return []
  }

  if (modeDefinition.codes.length === 0) {
    return []
  }

  let codes = modeDefinition.codes
  if (codes.includes('*')) {
    codes = territories.map(t => t.code)

    if (modeDefinition.exclude && Array.isArray(modeDefinition.exclude)) {
      codes = codes.filter((code: string) => !modeDefinition.exclude.includes(code))
    }
  }

  const codesSet = new Set(codes)
  return territories.filter(t => codesSet.has(t.code))
}

export function getInitialTerritoryMode(atlasConfig: Pick<AtlasConfig, 'hasTerritorySelector' | 'isWildcard' | 'territoryModeOptions'>): string {
  const options = atlasConfig.territoryModeOptions ?? []
  if (atlasConfig.hasTerritorySelector && options.length > 0) {
    return options[0]!.value
  }

  if (!atlasConfig.hasTerritorySelector || atlasConfig.isWildcard) {
    return 'all-territories'
  }

  throw new Error('No territory mode options available for atlas')
}
