import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import { ok } from '@/core/types/result'
import { loadAtlasConfiguration } from '@/services/atlas/atlas-config-loader'
import { territoryFeatures } from '@/services/data/geo-data-service'
import { JsonFileLoader } from '@/services/data/json-file-loader'

/** The countries of the world, the geometries of the topology of the atlas world */
export async function loadWorldCountries(): Promise<Result<GeoJSON.FeatureCollection, AtlasConfigError | JsonFileError | GeoDataError>> {
  const config = await loadAtlasConfiguration(FREE_WORLD_ATLAS_ID)
  if (!config.ok) {
    return config
  }

  const { dataPath } = config.value.atlasConfig.geoDataConfig
  const topology = await JsonFileLoader.loadUrl(dataPath)
  if (!topology.ok) {
    return topology
  }

  const features = territoryFeatures(topology.value, dataPath)
  if (!features.ok) {
    return features
  }
  return ok({ type: 'FeatureCollection', features: features.value })
}
