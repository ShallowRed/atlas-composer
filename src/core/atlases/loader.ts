import type { JSONAtlasConfig, JSONTerritoryConfig } from '#types'
import type {
  AtlasConfig,
  GeoDataConfig,
  TerritoryCollection,
  TerritoryCollections,
  TerritoryConfig,
} from '@/types'
import type { TerritoryCode } from '@/types/branded'

export interface AtlasSpecificConfig {
  territoryCollections?: TerritoryCollections
}

interface LoadedTerritories {
  all: TerritoryConfig[]
  isWildcard?: boolean
}

export interface LoadedAtlasConfig {
  atlasConfig: AtlasConfig
  atlasSpecificConfig: AtlasSpecificConfig
  territories: LoadedTerritories
}

function transformTerritory(territory: JSONTerritoryConfig): TerritoryConfig {
  return {
    code: territory.code as TerritoryCode,
    name: territory.name,
    center: territory.center,
    bounds: territory.bounds,
  }
}

function extractTerritories(config: JSONAtlasConfig) {
  if (config.territories === '*') {
    const placeholderTerritory: TerritoryConfig = {
      code: 'WORLD' as TerritoryCode,
      name: 'World',
      center: [0, 0],
      bounds: [[-180, -90], [180, 90]],
    }

    return {
      all: [placeholderTerritory],
      isWildcard: true,
    }
  }

  const allTerritories = config.territories.map(transformTerritory)

  if (allTerritories.length === 0) {
    throw new Error(`No territories found in ${config.id}`)
  }

  return {
    all: allTerritories,
  }
}

function createTerritoryCollections(
  config: JSONAtlasConfig,
  allTerritoryCodes?: string[],
): TerritoryCollections | undefined {
  if (!config.territoryCollections) {
    return undefined
  }

  const result: TerritoryCollections = {}

  for (const [setKey, setConfig] of Object.entries(config.territoryCollections)) {
    const collections: TerritoryCollection[] = setConfig.collections.map((collection) => {
      let codes: string[] = []

      if (collection.territories === '*') {
        if (allTerritoryCodes) {
          codes = [...allTerritoryCodes]
          if (collection.exclude) {
            codes = codes.filter(code => !collection.exclude!.includes(code))
          }
        }
        else {
          codes = ['*']
        }
      }
      else {
        codes = collection.territories
      }

      return {
        id: collection.id,
        label: collection.label,
        codes,
        exclude: collection.exclude,
      }
    })

    result[setKey] = {
      label: setConfig.label,
      selectionType: setConfig.selectionType,
      description: setConfig.description,
      collections,
    }
  }

  return result
}

function createGeoDataConfig(config: JSONAtlasConfig, territories: LoadedTerritories): GeoDataConfig {
  const baseUrl = import.meta.env.BASE_URL

  const dataPath = `${baseUrl}data/${config.dataSources.territories}`
  const metadataPath = `${baseUrl}data/${config.dataSources.metadata}`

  return {
    dataPath,
    metadataPath,
    territories: territories.all,
  }
}

function createAtlasConfig(
  config: JSONAtlasConfig,
  territories: LoadedTerritories,
  geoDataConfig: GeoDataConfig,
): AtlasConfig {
  return {
    id: config.id,
    name: config.name,
    category: config.category,
    geoDataConfig,
    projectionPreferences: config.projectionPreferences as AtlasConfig['projectionPreferences'],
    compositeTerritories: territories.isWildcard
      ? undefined
      : {
          territories: territories.all,
        },
  }
}

export function loadAtlasConfig(jsonConfig: JSONAtlasConfig): LoadedAtlasConfig {
  const territories = extractTerritories(jsonConfig)

  const allTerritoryCodes = territories.isWildcard
    ? undefined
    : territories.all.map(t => t.code)

  let territoryCollections: TerritoryCollections | undefined

  if (jsonConfig.territoryCollections) {
    territoryCollections = createTerritoryCollections(jsonConfig, allTerritoryCodes)
  }

  const geoDataConfig = createGeoDataConfig(jsonConfig, territories)

  const atlasConfig = createAtlasConfig(
    jsonConfig,
    territories,
    geoDataConfig,
  )

  const atlasSpecificConfig: AtlasSpecificConfig = {
    territoryCollections,
  }

  return {
    atlasConfig,
    atlasSpecificConfig,
    territories,
  }
}
