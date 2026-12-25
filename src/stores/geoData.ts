import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { BorderRule } from '@/core/atlases/border-rule'
import type { AppError, AtlasConfigError, ExportError, GeoDataError, InitializationError, JsonFileError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { EditorExport } from '@/services/export/composite-export-service'
import type { CompositeProjection } from '@/services/projection/composite-projection'
import type { Territory, TerritoryCode } from '@/types'
import type { AtlasId } from '@/types/branded'
import type { GeoJsonExport } from '@/types/geojson-export'

import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { defineStore } from 'pinia'
import { computed, markRaw, ref, toRaw, watch } from 'vue'
import { DEFAULT_BORDER_RULE } from '@/core/atlases/border-rule'
import { isFreeWorld } from '@/core/atlases/utils'
import { neighborCountries } from '@/core/geometry'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { err, ok } from '@/core/types/result'
import { TerritoryDataLoader } from '@/services/data/territory-data-loader'
import { loadWorldCountries } from '@/services/data/world-countries'
import { CompositeExportService } from '@/services/export/composite-export-service'

import { Cartographer } from '@/services/rendering/cartographer-service'
import { useAtlasStore } from '@/stores/atlas'
import { useBordersStore } from '@/stores/borders'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { logger } from '@/utils/logger'

const debug = logger.store.geoData

export const useGeoDataStore = defineStore('geoData', () => {
  const cartographer = ref<Cartographer | null>(null)

  const isLoading = ref(false)
  const error = ref<AppError | null>(null)
  const isInitialized = ref(false)
  const isReinitializing = ref(false)
  const renderKey = ref(0)

  const territoriesData = ref<Territory[]>([])

  // The territories of the active entries of the custom composite
  const filteredTerritories = computed(() => {
    const activeCodes = useViewStore().activeTerritoryCodes
    return territoriesData.value.filter(t => activeCodes.has(t.code as TerritoryCode))
  })

  // A configuration file applies to the custom composite of the cartographer
  const canImport = computed(() => cartographer.value?.customComposite != null)

  let initializationGeneration = 0
  let pendingInitialization: Promise<Result<void, GeoDataError>> | null = null

  const initialize = async (
    atlasConfigOverride?: any,
    generation = initializationGeneration,
  ): Promise<Result<void, GeoDataError>> => {
    if (isInitialized.value)
      return ok(undefined)

    const atlasStore = useAtlasStore()
    const projectionStore = useProjectionStore()

    try {
      isLoading.value = true
      error.value = null

      debug('Initializing for atlas: %s', atlasStore.selectedAtlasId)

      const atlasConfig = atlasConfigOverride || atlasStore.currentAtlasConfig

      if (!atlasConfig) {
        debug('Atlas config not loaded yet, deferring initialization')
        isLoading.value = false
        return ok(undefined)
      }

      debug('Using the atlas config %s (composite territories: %d)', atlasConfigOverride ? 'of the initialization' : 'of the atlas store', atlasConfig.compositeTerritories?.territories.length ?? 0)

      const geoDataConfig = atlasConfig.geoDataConfig
      const newCartographer = new Cartographer(geoDataConfig, {
        entryProvider: useCompositionEntriesStore().entryProvider,
        parameterProvider: useParameterStore().parameterProvider,
        activeTerritoryProvider: useViewStore().activeTerritoryProvider,
        referenceScale: projectionStore.referenceScale,
        isFreeWorld: isFreeWorld(atlasConfig.id),
      })
      const result = await newCartographer.init()
      if (generation !== initializationGeneration) {
        return ok(undefined)
      }

      if (!result.ok) {
        error.value = result.error
        debug('Geo data store initialization error: %O', result.error)
        return result
      }
      cartographer.value = newCartographer

      const cartographerId = Date.now()

      debug('Cartographer created (id: %d, atlas: %s)', cartographerId, atlasConfig.id)
      isInitialized.value = true
      return ok(undefined)
    }
    finally {
      isLoading.value = false
    }
  }

  const loadAllAtlasData = async (): Promise<Result<void, GeoDataError>> => {
    // A later reinitialization can replace the one awaited here
    let pending = pendingInitialization
    while (!cartographer.value && pending) {
      const result = await pending
      if (!result.ok) {
        return result
      }
      pending = pendingInitialization
    }

    if (!cartographer.value) {
      const result = await initialize()
      if (!result.ok) {
        return result
      }
    }

    const loadingCartographer = cartographer.value
    if (!loadingCartographer) {
      throw new Error('Cartographer not initialized')
    }

    const atlasStore = useAtlasStore()
    if (!atlasStore.currentAtlasConfig) {
      throw new Error('Atlas config not loaded')
    }

    try {
      isLoading.value = true
      error.value = null

      debug('Loading the territories of the atlas: %s', atlasStore.currentAtlasConfig.id)

      const result = await TerritoryDataLoader.create().loadTerritories(loadingCartographer.geoData)
      if (cartographer.value === loadingCartographer) {
        territoriesData.value = result.territories
        debug('Loaded %d territories', result.territories.length)
      }
      return ok(undefined)
    }
    finally {
      isLoading.value = false
    }
  }

  const clearAllData = () => {
    debug('Clearing all geodata')
    territoriesData.value = []
    error.value = null
  }

  const clearError = () => {
    error.value = null
  }

  const failInitialization = (failure: InitializationError) => {
    error.value ??= failure
  }

  const reinitialize = async (atlasConfigOverride?: any): Promise<Result<void, GeoDataError>> => {
    debug('Reinitializing - resetting state and reloading data (override: %s)', !!atlasConfigOverride)

    isInitialized.value = false
    territoriesData.value = []

    const oldCartographer = cartographer.value
    cartographer.value = null
    if (oldCartographer) {
      debug('Cleared existing cartographer instance')
    }

    const generation = ++initializationGeneration
    const pending = initialize(atlasConfigOverride, generation).finally(() => {
      if (generation === initializationGeneration) {
        pendingInitialization = null
      }
    })
    pendingInitialization = pending

    return pending
  }

  const triggerRender = () => {
    debug('triggerRender() - renderKey: %d → %d', renderKey.value, renderKey.value + 1)
    renderKey.value++
  }

  // The read of the countries of the world, shared by simultaneous calls; a read that lacks the countries of a rule is forgotten, and the next call reads again
  let worldRead: ReturnType<typeof loadWorldCountries> | null = null

  const readWorld = () => {
    worldRead ??= loadWorldCountries().then((world) => {
      if (!world.ok || Object.values(world.value).some(countries => !countries.ok)) {
        worldRead = null
      }
      return world
    })
    return worldRead
  }

  // The countries of the world by de facto control, or by the given rule
  const worldCountries = async (rule: BorderRule = DEFAULT_BORDER_RULE): Promise<Result<GeoJSON.FeatureCollection, AtlasConfigError | JsonFileError | GeoDataError>> => {
    const world = await readWorld()
    return world.ok ? world.value[rule] : world
  }

  const reportMissingNeighbors = (failure: AppError) => {
    debug('Neighbor countries not loaded: %O', failure)
    // The map keeps other borders than those that the person chose
    if (useBordersStore().rule !== DEFAULT_BORDER_RULE) {
      useUIStore().showErrorToast(failure, 5000)
    }
  }

  // The countries of the world around the territories of the atlas, by the rule of the composition, given to the cartographer of the custom composite
  const loadNeighbors = async (): Promise<void> => {
    const world = await readWorld()
    if (!world.ok) {
      reportMissingNeighbors(world.error)
      return
    }

    const target = cartographer.value
    const atlasConfig = useAtlasStore().currentAtlasConfig
    if (!target || !atlasConfig) {
      return
    }
    // The free world draws every country around its zones; an atlas leaves out each country that contains one of its territories
    const atlasFeatures = isFreeWorld(atlasConfig.id) ? [] : (await target.geoData.getCompleteData()).features
    if (cartographer.value !== target) {
      return
    }
    // Read after the last wait, since the rule can change meanwhile
    const countries = world.value[useBordersStore().rule]
    if (!countries.ok) {
      reportMissingNeighbors(countries.error)
      return
    }
    target.setNeighbors(markRaw(neighborCountries(countries.value, atlasFeatures)))
    triggerRender()
  }

  // An opening loads the countries at its end. Synchronous, to read the state of the opening that changes the rule
  watch(() => useBordersStore().rule, () => {
    if (!isReinitializing.value) {
      void loadNeighbors()
    }
  }, { flush: 'sync' })

  const setReinitializing = (value: boolean) => {
    isReinitializing.value = value
  }

  // The state of the editor that the file keeps beside the active territories
  function editorExport(): EditorExport {
    const entriesStore = useCompositionEntriesStore()
    const activeCodes = useViewStore().activeTerritoryCodes
    const presetDefaults = usePresetDefaultsStore()
    const mainMap = entriesStore.entries.find(({ traced }) => traced)
    const { referenceScale, dimensions } = presetDefaults.referenceCanvas()
    return {
      uncheckedCodes: new Set(entriesStore.entries.map(({ code }) => code).filter(code => !activeCodes.has(code))),
      ...(mainMap?.traced && { tracedMainMap: { code: mainMap.code, bounds: mainMap.traced } }),
      layoutZoneCodes: entriesStore.layoutZoneCodes,
      presetId: presetDefaults.presetId,
      proposal: presetDefaults.proposal,
      borders: useBordersStore().rule,
      reference: {
        codes: new Set(Object.keys(presetDefaults.presetParameters) as TerritoryCode[]),
        parameterProvider: presetDefaults.referenceParameterProvider,
        referenceScale,
        canvasDimensions: dimensions,
      },
    }
  }

  function exportConfiguration(): Result<CompositeProjectionConfig, ExportError> {
    const customComposite = cartographer.value?.customComposite
    const atlasConfig = useAtlasStore().currentAtlasConfig
    if (!customComposite || !atlasConfig) {
      return err({ code: 'EXPORT_NOT_AVAILABLE' })
    }

    const projectionStore = useProjectionStore()
    const config = CompositeExportService.exportToJSON(
      // The ref unwraps the private fields of the class out of its type
      customComposite as CompositeProjection,
      atlasConfig.id as AtlasId,
      atlasConfig.name,
      useParameterStore().parameterProvider,
      projectionStore.referenceScale ?? DEFAULT_REFERENCE_SCALE,
      projectionStore.canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS,
      editorExport(),
    )
    const [first, ...others] = config.territories
    if (!first) {
      return err({ code: 'EXPORT_NO_TERRITORY' })
    }
    return ok({ ...config, territories: [first, ...others] })
  }

  // The outlines of the territories, each at the place of its frame
  async function exportGeoJson(): Promise<Result<GeoJsonExport, ExportError | AtlasConfigError | JsonFileError | GeoDataError>> {
    const configuration = exportConfiguration()
    if (!configuration.ok) {
      return configuration
    }
    const countries = isFreeWorld(configuration.value.metadata.atlasId) ? await worldCountries(useBordersStore().rule) : null
    if (countries && !countries.ok) {
      return countries
    }
    const features = countries?.value.features ?? toRaw(territoriesData.value).flatMap(({ data }) => data.features)
    // eslint-disable-next-line no-restricted-syntax -- the only load of the service
    const { exportTerritories } = await import('@/services/export/geojson-export-service')
    return ok(exportTerritories(configuration.value, features))
  }

  return {
    cartographer,

    isLoading,
    error,
    isInitialized,
    isReinitializing,
    territoriesData,
    renderKey, // Expose render key for components to watch

    filteredTerritories,
    canImport,

    reinitialize,
    setReinitializing,
    loadAllAtlasData,
    clearAllData,
    clearError,
    failInitialization,
    exportConfiguration,
    exportGeoJson,
    loadNeighbors,
    worldCountries,
    triggerRender, // Expose method to force re-render
  }
})
