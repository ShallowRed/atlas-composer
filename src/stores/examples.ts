import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { Topology } from 'topojson-specification'
import type { I18nValue } from '#types'
import type { CompositionDemoInput, Earthquake, ExampleDefinition, Place, TerritoryContours } from '@/core/examples'
import type { AtlasConfigError, GeoDataError, JsonFileError, PresetError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { AtlasId, PresetId } from '@/types/branded'
import { defineStore } from 'pinia'
import { markRaw, ref } from 'vue'
import { EARTHQUAKE_FEED } from '@/core/examples'
import { err, ok } from '@/core/types/result'
import { loadAtlasConfiguration } from '@/services/atlas/atlas-config-loader'
import { loadExplanations } from '@/services/atlas/explanations-loader'
import { territoryFeatures } from '@/services/data/geo-data-service'
import { JsonFileLoader } from '@/services/data/json-file-loader'
import { PresetLoader } from '@/services/presets/preset-loader'

// The preset of an example and the topology of its entities, which useExampleMap draws
export interface ExampleMapSource {
  config: CompositeProjectionConfig
  topology: Topology
  territories?: TerritoryContours
  territoryNames?: Map<string, I18nValue>
}

export interface PresetPreviewSource {
  config: CompositeProjectionConfig
  territories: TerritoryContours
  territoryNames: Map<string, I18nValue>
}

export interface CompositionDemoSource {
  input: CompositionDemoInput
  territoryNames: Map<string, I18nValue>
}

interface AtlasContoursEntry {
  territories: TerritoryContours
  territoryNames: Map<string, I18nValue>
}

interface EarthquakeFeature {
  geometry?: { coordinates?: unknown }
  properties?: { mag?: unknown, place?: unknown, time?: unknown }
}

// The feed is read without a schema: a feature without a position or a magnitude is left out
function earthquakeOf({ geometry, properties }: EarthquakeFeature): Earthquake[] {
  const [longitude, latitude] = Array.isArray(geometry?.coordinates) ? geometry.coordinates : []
  const magnitude = properties?.mag
  if (typeof longitude !== 'number' || typeof latitude !== 'number' || typeof magnitude !== 'number') {
    return []
  }
  return [{ longitude, latitude, magnitude, label: String(properties?.place ?? ''), time: Number(properties?.time ?? 0) }]
}

function mergeTerritoryNames(atlasNames: ReadonlyMap<string, I18nValue>, config: CompositeProjectionConfig): Map<string, I18nValue> {
  const names = new Map(atlasNames)
  for (const territory of config.territories) {
    if (!names.has(territory.code) && territory.name) {
      names.set(territory.code, territory.name)
    }
  }
  return names
}

export const useExamplesStore = defineStore('examples', () => {
  const earthquakesUnavailable = ref(false)
  let earthquakes: Promise<Earthquake[]> | null = null

  const presetCache = new Map<PresetId, ReturnType<typeof PresetLoader.loadPreset>>()
  const topologyCache = new Map<string, Promise<Result<Topology, JsonFileError>>>()
  const atlasContoursCache = new Map<AtlasId, Promise<Result<AtlasContoursEntry, AtlasConfigError | GeoDataError>>>()

  function cachedPreset(presetId: PresetId) {
    let pending = presetCache.get(presetId)
    if (!pending) {
      pending = PresetLoader.loadPreset(presetId).then((result) => {
        if (!result.ok) {
          presetCache.delete(presetId)
        }
        return result
      })
      presetCache.set(presetId, pending)
    }
    return pending
  }

  function cachedTopology(dataPath: string) {
    let pending = topologyCache.get(dataPath)
    if (!pending) {
      pending = JsonFileLoader.loadJSON<Topology>(dataPath).then((result) => {
        if (!result.ok) {
          topologyCache.delete(dataPath)
          return result
        }
        return ok(markRaw(result.value))
      })
      topologyCache.set(dataPath, pending)
    }
    return pending
  }

  function cachedAtlasContours(atlasId: AtlasId) {
    let pending = atlasContoursCache.get(atlasId)
    if (!pending) {
      pending = (async (): Promise<Result<AtlasContoursEntry, AtlasConfigError | GeoDataError>> => {
        const atlas = await loadAtlasConfiguration(atlasId)
        if (!atlas.ok) {
          return atlas
        }
        const { dataPath } = atlas.value.atlasConfig.geoDataConfig
        const topology = await JsonFileLoader.loadUrl(dataPath)
        if (!topology.ok) {
          return topology
        }
        const features = territoryFeatures(topology.value, dataPath)
        if (!features.ok) {
          return features
        }
        const territories = markRaw<TerritoryContours>({
          type: 'FeatureCollection',
          features: features.value as TerritoryContours['features'],
        })
        const territoryNames = new Map(atlas.value.territories.all.map(({ code, name }) => [code as string, name]))
        return ok({ territories, territoryNames })
      })().then((result) => {
        if (!result.ok) {
          atlasContoursCache.delete(atlasId)
        }
        return result
      })
      atlasContoursCache.set(atlasId, pending)
    }
    return pending
  }

  async function loadPresetPreview(presetId: PresetId): Promise<Result<PresetPreviewSource, PresetError | AtlasConfigError | GeoDataError>> {
    const preset = await cachedPreset(presetId)
    if (!preset.ok) {
      return preset
    }
    if (preset.value.type !== 'composite-custom') {
      throw new Error(`[ExamplesStore] Preset ${presetId} is not a composite-custom preset`)
    }
    const contours = await cachedAtlasContours(preset.value.atlasId)
    if (!contours.ok) {
      return contours
    }
    return ok({
      config: preset.value.config,
      territories: contours.value.territories,
      territoryNames: mergeTerritoryNames(contours.value.territoryNames, preset.value.config),
    })
  }

  async function loadExampleMap(
    example: ExampleDefinition,
    presetId: PresetId = example.presetId,
  ): Promise<Result<ExampleMapSource, PresetError | AtlasConfigError | GeoDataError>> {
    const preset = await cachedPreset(presetId)
    if (!preset.ok) {
      return preset
    }
    if (preset.value.type !== 'composite-custom') {
      throw new Error(`[ExamplesStore] Example ${example.id}: preset ${presetId} is not a composite-custom preset`)
    }

    const data = await cachedTopology(example.dataPath)
    if (!data.ok) {
      return err(data.error)
    }

    if (!example.presetIds && !example.scaleRatioReferenceCode) {
      return ok({ config: preset.value.config, topology: data.value })
    }

    const contours = await cachedAtlasContours(preset.value.atlasId)
    if (!contours.ok) {
      return contours
    }

    return ok({
      config: preset.value.config,
      topology: data.value,
      territories: contours.value.territories,
      territoryNames: mergeTerritoryNames(contours.value.territoryNames, preset.value.config),
    })
  }

  async function loadCompositionDemo(presetId: PresetId): Promise<Result<CompositionDemoSource, PresetError | AtlasConfigError | GeoDataError>> {
    const [preview, places] = await Promise.all([
      loadPresetPreview(presetId),
      JsonFileLoader.loadJSON<Place[]>('examples/world-places.json'),
    ])
    if (!preview.ok) {
      return preview
    }
    if (!places.ok) {
      return places
    }

    return ok({
      input: { config: preview.value.config, territories: preview.value.territories, places: places.value },
      territoryNames: preview.value.territoryNames,
    })
  }

  // The store keeps the feed while the app runs, whichever preset the demo draws: a failed read is retried on reload
  function loadEarthquakes(): Promise<Earthquake[]> {
    earthquakes ??= JsonFileLoader.loadUrl<{ features?: unknown }>(EARTHQUAKE_FEED).then((feed) => {
      const features = feed.ok && Array.isArray(feed.value?.features) ? feed.value.features as EarthquakeFeature[] : null
      earthquakesUnavailable.value = features === null
      return features?.flatMap(earthquakeOf) ?? []
    })
    return earthquakes
  }

  return { earthquakesUnavailable, loadExplanations, loadPresetPreview, loadExampleMap, loadCompositionDemo, loadEarthquakes }
})
