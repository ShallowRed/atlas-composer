import type { AtlasId } from '@/types/branded'
import { validateConfig } from '@atlas-composer/specification'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { loadAtlasFromConfigs, readAtlasContours, stubWorldTopology } from '@/__tests__/test-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import { err, ok } from '@/core/types/result'
import { GeoDataService } from '@/services/data/geo-data-service'
import { TerritoryDataLoader } from '@/services/data/territory-data-loader'
import { Cartographer } from '@/services/rendering/cartographer-service'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useProjectionStore } from '@/stores/projection'
import { useViewStore } from '@/stores/view'
import { createTerritoryCode } from '@/types/branded'

const FRANCE = 'france' as AtlasId

// The cartographer is built without init(), which loads the geographic data; withoutNeighbors leaves out the read of the neighbors by initializeAtlas
async function openFranceWithCartographer({ withComposite, withoutNeighbors = false }: { withComposite: boolean, withoutNeighbors?: boolean }) {
  await startApplication(FRANCE)
  const geoDataStore = useGeoDataStore()
  const loadNeighbors = withoutNeighbors ? vi.spyOn(geoDataStore, 'loadNeighbors').mockResolvedValue() : null
  await useCompositionStore().initializeAtlas()
  loadNeighbors?.mockRestore()
  const atlasConfig = useAtlasStore().currentAtlasConfig!
  geoDataStore.cartographer = new Cartographer(atlasConfig.geoDataConfig, undefined, withComposite
    ? {
        entryProvider: useCompositionEntriesStore().entryProvider,
        parameterProvider: useParameterStore().parameterProvider,
        activeTerritoryProvider: useViewStore().activeTerritoryProvider,
        referenceScale: useProjectionStore().referenceScale,
      }
    : undefined)
  return { atlasConfig, geoDataStore, cartographer: geoDataStore.cartographer! }
}

// The topology of the world answered with each status in turn, each answer held until its release
function holdWorldTopology(statuses: number[]) {
  const releases: Array<() => void> = []
  const topologyFetches = vi.fn()
  stubWorldTopology(async (world) => {
    const status = statuses[topologyFetches.mock.calls.length]!
    topologyFetches()
    await new Promise<void>(resolve => releases.push(resolve))
    return status === 200 ? new Response(world) : new Response('', { status })
  })
  return { topologyFetches, releaseAll: () => releases.splice(0).forEach(release => release()) }
}

const codesOf = (features: readonly GeoJSON.Feature[]) => features.map(feature => feature.properties?.code)

describe('geoData store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('loadNeighbors', () => {
    // The geographic data of the cartographer are the contours of France
    beforeEach(() => {
      vi.spyOn(GeoDataService.prototype, 'getCompleteData').mockResolvedValue(readAtlasContours('france'))
    })

    it('reads the world once for simultaneous calls', async () => {
      const { geoDataStore, cartographer } = await openFranceWithCartographer({ withComposite: true, withoutNeighbors: true })
      const { topologyFetches, releaseAll } = holdWorldTopology([200])
      const renderKey = geoDataStore.renderKey

      const calls = [geoDataStore.loadNeighbors(), geoDataStore.loadNeighbors()]
      await vi.waitFor(() => expect(topologyFetches).toHaveBeenCalled())
      releaseAll()
      await Promise.all(calls)

      expect(topologyFetches).toHaveBeenCalledTimes(1)
      expect(codesOf(cartographer.neighbors)).toContain('WD-724')
      expect(codesOf(cartographer.neighbors)).not.toContain('WD-250')
      expect(geoDataStore.renderKey).toBeGreaterThan(renderKey)
    })

    it('gives nothing without a cartographer, and the next call gives the neighbors without reading again', async () => {
      const { geoDataStore, cartographer } = await openFranceWithCartographer({ withComposite: true, withoutNeighbors: true })
      const { topologyFetches, releaseAll } = holdWorldTopology([200])

      geoDataStore.cartographer = null
      const renderKey = geoDataStore.renderKey
      const call = geoDataStore.loadNeighbors()
      await vi.waitFor(() => expect(topologyFetches).toHaveBeenCalled())
      releaseAll()
      await call
      expect(cartographer.neighbors).toEqual([])
      expect(geoDataStore.renderKey).toBe(renderKey)

      geoDataStore.cartographer = cartographer
      await geoDataStore.loadNeighbors()

      expect(topologyFetches).toHaveBeenCalledTimes(1)
      expect(codesOf(cartographer.neighbors)).toContain('WD-724')
    })

    it('gives the free world every country of the world, the countries of its own atlas included', async () => {
      const geoDataStore = await openFreeWorldWithCartographer()
      useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
      stubWorldTopology()
      // The read that the opening started, without the topology of the world, fails and is forgotten
      await vi.waitFor(async () => {
        await geoDataStore.loadNeighbors()
        expect(geoDataStore.cartographer!.neighbors).toHaveLength(readAtlasContours('world').features.length)
      })
      expect(codesOf(geoDataStore.cartographer!.neighbors)).toContain('WD-250')
      const countries = await geoDataStore.worldCountries()
      expect(countries.ok && countries.value.features).toHaveLength(readAtlasContours('world').features.length)
    })

    it('reads the countries of the world once for the drawing of a zone and for the neighbors, during an initialization as after it', async () => {
      const { geoDataStore } = await openFranceWithCartographer({ withComposite: true, withoutNeighbors: true })
      const { topologyFetches, releaseAll } = holdWorldTopology([200])
      const initialization = useCompositionStore().initializeAtlas()
      expect(useCompositionStore().isInitializing).toBe(true)

      const reads = [geoDataStore.worldCountries(), geoDataStore.worldCountries(), geoDataStore.loadNeighbors()]
      await vi.waitFor(() => expect(topologyFetches).toHaveBeenCalled())
      releaseAll()
      const [first, second] = await Promise.all(reads) as Array<Awaited<ReturnType<typeof geoDataStore.worldCountries>>>
      await initialization

      expect(topologyFetches).toHaveBeenCalledTimes(1)
      expect(first!.ok && second!.ok && first!.value === second!.value).toBe(true)
    })

    it('reads the world again after a failed read', async () => {
      const { geoDataStore, cartographer } = await openFranceWithCartographer({ withComposite: true, withoutNeighbors: true })
      const { topologyFetches, releaseAll } = holdWorldTopology([404, 200])

      const failed = geoDataStore.loadNeighbors()
      await vi.waitFor(() => expect(topologyFetches).toHaveBeenCalledTimes(1))
      releaseAll()
      await failed
      expect(cartographer.neighbors).toEqual([])

      const next = geoDataStore.loadNeighbors()
      await vi.waitFor(() => expect(topologyFetches).toHaveBeenCalledTimes(2))
      releaseAll()
      await next

      expect(codesOf(cartographer.neighbors)).toContain('WD-724')
    })
  })

  describe('superseded loads', () => {
    async function holdCartographerInit() {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const geoDataStore = useGeoDataStore()
      vi.mocked(geoDataStore.reinitialize).mockRestore()
      vi.mocked(geoDataStore.loadAllAtlasData).mockRestore()
      const releases: Array<() => void> = []
      const init = vi.spyOn(Cartographer.prototype, 'init').mockImplementation(() => new Promise((resolve) => {
        releases.push(() => resolve(ok(undefined)))
      }))
      return { geoDataStore, init, releases, atlasConfig: useAtlasStore().currentAtlasConfig! }
    }

    function stubDataLoader() {
      const releases: Array<() => void> = []
      const held = <T>(value: T) => new Promise<T>((resolve) => {
        releases.push(() => resolve(value))
      })
      vi.spyOn(TerritoryDataLoader, 'create').mockReturnValue({
        loadTerritories: () => held({ territories: [{ code: 'FR-MET' }] }),
        loadUnifiedData: () => held({ data: { type: 'FeatureCollection', features: [] } }),
      } as unknown as TerritoryDataLoader)
      return releases
    }

    it('gives a custom composite to the cartographer of the free world, and none to the atlas world in the unified view', async () => {
      const { geoDataStore, init } = await holdCartographerInit()
      init.mockResolvedValue(ok(undefined))
      await loadAtlasFromConfigs(FREE_WORLD_ATLAS_ID)
      useAtlasStore().selectedAtlasId = FREE_WORLD_ATLAS_ID
      const world = getAtlasConfig(FREE_WORLD_ATLAS_ID)

      useViewStore().viewMode = 'composite-custom'
      await geoDataStore.reinitialize(world)
      expect(geoDataStore.cartographer!.customComposite).not.toBeNull()
      expect(geoDataStore.canImport).toBe(true)

      useViewStore().viewMode = 'unified'
      await geoDataStore.reinitialize(world)
      expect(geoDataStore.cartographer!.customComposite).toBeNull()
      expect(geoDataStore.canImport).toBe(false)
    })

    it('keeps the cartographer of the latest initialization when an earlier one answers last', async () => {
      const { geoDataStore, releases, atlasConfig } = await holdCartographerInit()

      const first = geoDataStore.reinitialize(atlasConfig)
      const second = geoDataStore.reinitialize(atlasConfig)
      releases[1]!()
      await second
      const latest = geoDataStore.cartographer
      releases[0]!()
      await first

      expect(latest).not.toBeNull()
      expect(geoDataStore.cartographer).toBe(latest)
    })

    it('ignores the failure of an earlier initialization', async () => {
      const { geoDataStore, init, atlasConfig } = await holdCartographerInit()
      init.mockImplementationOnce(async () => {
        await geoDataStore.reinitialize(atlasConfig)
        return err({ code: 'JSON_FILE_NOT_FOUND', path: 'first' })
      })
      init.mockResolvedValue(ok(undefined))

      await geoDataStore.reinitialize(atlasConfig)

      expect(geoDataStore.error).toBeNull()
    })

    it('builds one cartographer when a load starts during an initialization', async () => {
      const { geoDataStore, init, releases, atlasConfig } = await holdCartographerInit()
      const dataReleases = stubDataLoader()

      const initialization = geoDataStore.reinitialize(atlasConfig)
      const load = geoDataStore.loadAllAtlasData('all-territories')
      releases[0]!()
      await initialization
      await vi.waitFor(() => expect(dataReleases).toHaveLength(2))
      dataReleases.forEach(release => release())
      await load

      expect(init).toHaveBeenCalledTimes(1)
      expect(geoDataStore.territoriesData).toEqual([{ code: 'FR-MET' }])
    })

    it('waits for the latest initialization when a later one replaces the awaited one', async () => {
      const { geoDataStore, init, releases, atlasConfig } = await holdCartographerInit()
      const dataReleases = stubDataLoader()

      void geoDataStore.reinitialize(atlasConfig)
      const load = geoDataStore.loadAllAtlasData('all-territories')
      const latest = geoDataStore.reinitialize(atlasConfig)
      releases[0]!()
      await new Promise(resolve => setTimeout(resolve))
      releases[1]!()
      await latest
      await vi.waitFor(() => expect(dataReleases).toHaveLength(2))
      dataReleases.forEach(release => release())
      await load

      expect(init).toHaveBeenCalledTimes(2)
      expect(geoDataStore.territoriesData).toEqual([{ code: 'FR-MET' }])
    })

    it('reloads nothing without a cartographer', async () => {
      await startApplication(FRANCE)

      await expect(useGeoDataStore().reloadUnifiedData('all-territories')).resolves.toBeUndefined()
      expect(useGeoDataStore().rawUnifiedData).toBeNull()
    })

    it('drops the reloaded data of a cartographer that another one replaced', async () => {
      const { geoDataStore, atlasConfig } = await holdCartographerInit()
      vi.mocked(Cartographer.prototype.init).mockResolvedValue(ok(undefined))
      await geoDataStore.reinitialize(atlasConfig)
      const dataReleases = stubDataLoader()

      const reload = geoDataStore.reloadUnifiedData('all-territories')
      await geoDataStore.reinitialize(atlasConfig)
      await vi.waitFor(() => expect(dataReleases).toHaveLength(1))
      dataReleases[0]!()
      await reload

      expect(geoDataStore.rawUnifiedData).toBeNull()
    })

    it('drops the data of a cartographer that another one replaced', async () => {
      const { geoDataStore, atlasConfig } = await holdCartographerInit()
      vi.mocked(Cartographer.prototype.init).mockResolvedValue(ok(undefined))
      await geoDataStore.reinitialize(atlasConfig)
      const dataReleases = stubDataLoader()

      const load = geoDataStore.loadAllAtlasData('all-territories')
      await geoDataStore.reinitialize(atlasConfig)
      await vi.waitFor(() => expect(dataReleases).toHaveLength(2))
      dataReleases.forEach(release => release())
      await load

      expect(geoDataStore.territoriesData).toEqual([])
      expect(geoDataStore.rawUnifiedData).toBeNull()
    })
  })

  describe('exportConfiguration', () => {
    it('exports a valid configuration of the open atlas', async () => {
      const { atlasConfig, geoDataStore } = await openFranceWithCartographer({ withComposite: true })

      const result = geoDataStore.exportConfiguration()
      if (!result.ok) {
        throw new Error(result.error.code)
      }
      const exported = result.value

      expect(validateConfig(JSON.parse(JSON.stringify(exported)))).toMatchObject({ valid: true, errors: [] })
      expect(exported.metadata).toMatchObject({ atlasId: atlasConfig.id, atlasName: atlasConfig.name })
      expect(exported.territories.map(territory => territory.code))
        .toEqual(geoDataStore.cartographer!.customComposite!.exportConfig().subProjections.map(sub => sub.territoryCode))
    })

    it('fails without a composite projection', async () => {
      const { geoDataStore } = await openFranceWithCartographer({ withComposite: false })

      expect(geoDataStore.exportConfiguration()).toEqual({ ok: false, error: { code: 'EXPORT_NOT_AVAILABLE' } })
    })

    it('exports the checked territories only', async () => {
      const { geoDataStore } = await openFranceWithCartographer({ withComposite: true })
      useViewStore().setActiveTerritories(['FR-RE', 'FR-MET'].map(createTerritoryCode))

      const result = geoDataStore.exportConfiguration()
      expect(result.ok && result.value.territories.map(territory => territory.code)).toEqual(['FR-MET', 'FR-RE'])
    })

    it('fails without a checked territory', async () => {
      const { geoDataStore } = await openFranceWithCartographer({ withComposite: true })
      useViewStore().setActiveTerritories([])

      expect(geoDataStore.exportConfiguration()).toEqual({ ok: false, error: { code: 'EXPORT_NO_TERRITORY' } })
    })
  })
})
