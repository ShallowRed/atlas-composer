import type { BorderRule } from '@/core/atlases/border-rule'
import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import { ok } from '@/core/types/result'
import { loadAtlasConfiguration } from '@/services/atlas/atlas-config-loader'
import { territoryFeatures } from '@/services/data/geo-data-service'
import { JsonFileLoader } from '@/services/data/json-file-loader'

// The object of the topology of the atlas world that holds the countries of the maps of the United Nations, written by scripts/geodata/prepare.ts
const UN_MAPS_OBJECT = 'unMaps'

/** The countries of the world by the rule of their borders. A topology written before the maps of the United Nations has the countries by de facto control only */
export type WorldCountries = Record<BorderRule, Result<GeoJSON.FeatureCollection, GeoDataError>>

/** Reads the countries of the world, the geometries of the topology of the atlas world */
export async function loadWorldCountries(): Promise<Result<WorldCountries, AtlasConfigError | JsonFileError>> {
  const config = await loadAtlasConfiguration(FREE_WORLD_ATLAS_ID)
  if (!config.ok) {
    return config
  }

  const { dataPath } = config.value.atlasConfig.geoDataConfig
  const topology = await JsonFileLoader.loadUrl(dataPath)
  if (!topology.ok) {
    return topology
  }

  const countriesOf = (objectName?: string): Result<GeoJSON.FeatureCollection, GeoDataError> => {
    const features = territoryFeatures(topology.value, dataPath, objectName)
    return features.ok ? ok({ type: 'FeatureCollection', features: features.value }) : features
  }
  return ok({ 'de-facto': countriesOf(), 'un-maps': countriesOf(UN_MAPS_OBJECT) })
}
