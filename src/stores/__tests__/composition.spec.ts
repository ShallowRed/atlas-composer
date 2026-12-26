import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasConfigError, PresetError } from '@/core/types/errors'
import type { AtlasConfig } from '@/types/atlas'
import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildApplicationComposite, importIntoApplication, openAtlasWithCartographer, openCompositeWithContours, openFreeWorldWithCartographer, openLinkOf, SAVED_COMPOSITION_KEY, startApplication, startEditor } from '@/__tests__/composite-utils'
import { readPresetFiles } from '@/__tests__/test-utils'
import { rectsOverlap } from '@/core/positioning'
import { frameRect } from '@/core/positioning/fit'
import { compositionStateFromConfig } from '@/core/presets/composition-state'
import { extractTerritoryParameters } from '@/core/presets/converter'
import { FALLBACK_PROJECTION_ID } from '@/core/projections/defaults'
import { err, ok } from '@/core/types/result'
import { packComposition, parseSharedLink } from '@/core/view'
import { isZoneCode } from '@/core/zones'
import { JsonFileLoader } from '@/services/data/json-file-loader'
import { PresetLoader } from '@/services/presets/preset-loader'
import { Cartographer } from '@/services/rendering/cartographer-service'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useHistoryStore } from '@/stores/history'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { createPresetId, createProjectionId } from '@/types/branded'

const FRANCE = 'france' as AtlasId

type CompositionStore = ReturnType<typeof useCompositionStore>

async function readPresetConfig(file: string) {
  return JSON.parse(await readFile(`configs/presets/france/${file}.json`, 'utf8')) as CompositeProjectionConfig
}

function territoryCodes(): TerritoryCode[] {
  return useAtlasStore().territories.map(({ code }) => code as TerritoryCode)
}

// The entry of a territory as the catalogue gives it
function catalogueEntry(code: TerritoryCode) {
  const { name, bounds } = useAtlasStore().territories.find(territory => territory.code === code)!
  return { code, name, bounds }
}

const entryCodes = () => useCompositionEntriesStore().entries.map(({ code }) => code)

function compositionLeft() {
  const parameterStore = useParameterStore()
  const projectionStore = useProjectionStore()
  return {
    territoryParameters: Object.fromEntries(territoryCodes().map(code => [code, parameterStore.getTerritoryParameters(code)])),
    activeTerritories: [...useViewStore().activeTerritoryCodes],
    canvas: { referenceScale: projectionStore.referenceScale, dimensions: projectionStore.canvasDimensions },
  }
}

function reinitializedTerritories() {
  const [atlasConfig] = vi.mocked(useGeoDataStore().reinitialize).mock.calls.at(-1) as [AtlasConfig]
  return atlasConfig.compositeTerritories?.territories.map(({ code }) => code)
}

function stubFetchFailingOn(path: string) {
  vi.stubGlobal('fetch', async (url: string) => url.includes(path)
    ? new Response('', { status: 404 })
    : new Response(await readFile(`.${url}`, 'utf8')))
}

async function startMapViewWithMissingFile(notFoundPath: string) {
  await startApplication(FRANCE)
  const geoDataStore = useGeoDataStore()
  vi.mocked(geoDataStore.reinitialize).mockRestore()
  vi.mocked(geoDataStore.loadAllAtlasData).mockRestore()
  stubFetchFailingOn(notFoundPath)

  await useCompositionStore().startMapView()
  return geoDataStore
}

describe('composition store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  describe('initializeAtlas', () => {
    it('fails when the default preset does not load', async () => {
      await startApplication(FRANCE)
      usePresetDefaultsStore().storePresetId(createPresetId('france-inhabited-equal'))
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId: 'nonexistent' }))

      const result = await useCompositionStore().initializeAtlas()

      expect(result).toEqual(err({ code: 'PRESET_UNKNOWN', presetId: 'nonexistent' }))
      expect(usePresetDefaultsStore().presetId).toBeNull()
      expect(useGeoDataStore().isReinitializing).toBe(false)
      expect(useAppStore().state).toBe('error')
    })

    it('opens the selected atlas', async () => {
      await startApplication(FRANCE)
      const atlasStore = useAtlasStore()

      await useCompositionStore().selectAtlas('europe' as AtlasId)

      expect(atlasStore.selectedAtlasId).toBe('europe')
      expect(atlasStore.currentAtlasConfig?.id).toBe('europe')
    })

    it('opens the atlas on its default layout, whose zone counts as given by the layout', async () => {
      await startApplication(FRANCE)

      await useCompositionStore().selectAtlas('europe' as AtlasId)

      expect(useCompositionEntriesStore().layoutZoneCodes).toEqual(['ZZ-1'])
      expect(useCompositionEntriesStore().tracedZoneCodes).toEqual([])
    })

    it('reads the scale and the position of a zone of the layout in a link', async () => {
      await startApplication('europe' as AtlasId)

      await useCompositionStore().startMapView(parseSharedLink({ atlas: 'europe', t: JSON.stringify({ 's_ZZ-1': 1.5, 'tx_ZZ-1': -40, 'ty_ZZ-1': 10 }) }))

      const zone = 'ZZ-1' as TerritoryCode
      expect(useParameterStore().getTerritoryParameters(zone).scaleMultiplier).toBe(1.5)
      expect(useParameterStore().getTerritoryTranslation(zone)).toEqual({ x: -40, y: 10 })
    })

    it('opens nothing when the atlas is already selected', async () => {
      await startApplication(FRANCE)
      const loadAtlas = vi.spyOn(useAtlasStore(), 'loadAtlas')

      await useCompositionStore().selectAtlas(FRANCE)

      expect(loadAtlas).not.toHaveBeenCalled()
    })

    it('opens a chosen preset from a shared link, resolves its atlas alone, and resets presetId on proposal, import or free world', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      const presetDefaults = usePresetDefaultsStore()

      await compositionStore.startMapView(parseSharedLink({ atlas: 'france', preset: 'france-inhabited-equal' }))
      expect(presetDefaults.presetId).toBe('france-inhabited-equal')
      expect(useViewStore().activeTerritoryCodes.has('FR-NC' as TerritoryCode)).toBe(true)

      await compositionStore.startMapView(parseSharedLink({ preset: 'europe-adjusted-east' }))
      expect(useAtlasStore().selectedAtlasId).toBe('europe')
      expect(presetDefaults.presetId).toBe('europe-adjusted-east')

      await compositionStore.startMapView(parseSharedLink({ atlas: 'france' }))
      expect(presetDefaults.presetId).toBe('france-inhabited-adjusted')

      const loadResult = await compositionStore.loadPreset({ presetId: createPresetId('france-departments-equal') })
      expect(loadResult.ok).toBe(true)
      expect(presetDefaults.presetId).toBe('france-departments-equal')

      const importedConfig = await readPresetConfig('france-inhabited-equal')
      const importResult = await compositionStore.importConfiguration(importedConfig)
      expect(importResult.ok).toBe(true)
      expect(presetDefaults.presetId).toBeNull()

      await openCompositeWithContours('japan' as AtlasId)
      expect(usePresetDefaultsStore().presetId).toBe('japan-inhabited-equal')
      useCompositionStore().startProposal(['JP-MAIN' as TerritoryCode, 'JP-RYU' as TerritoryCode], { arrangement: 'insets-right', scaleMode: 'readable' })
      expect(usePresetDefaultsStore().presetId).toBeNull()

      await useCompositionStore().openFreeWorld()
      expect(usePresetDefaultsStore().presetId).toBeNull()
    })
  })

  describe('the composition of a link', () => {
    const JAPAN = 'japan' as AtlasId
    const UNREADABLE = [expect.objectContaining({ error: { code: 'LINK_UNREADABLE' }, duration: 0 })]
    const toasts = () => useUIStore().toasts

    afterEach(() => {
      localStorage.clear()
      vi.unstubAllGlobals()
    })

    async function japanWithoutFirst() {
      const geoDataStore = await openAtlasWithCartographer(JAPAN)
      const [first] = useViewStore().activeTerritoryCodes
      useCompositionStore().removeTerritoryFromComposite(first!)
      const exported = geoDataStore.exportConfiguration()
      if (!exported.ok) {
        throw new Error(exported.error.code)
      }
      return { file: JSON.parse(JSON.stringify(exported.value)) as CompositeProjectionConfig, unchecked: first! }
    }

    it('opens without message, and its traced zones count as such', async () => {
      await japanWithoutFirst()
      const unchecked = 'JP-MAIN' as TerritoryCode
      useCompositionStore().addZone([[-10, 35], [30, 60]])
      const exported = useGeoDataStore().exportConfiguration()

      expect(await openLinkOf(JSON.parse(JSON.stringify(exported.ok && exported.value)))).toBe(true)
      expect(useCompositionEntriesStore().tracedZoneCodes).toEqual(['ZZ-1'])

      expect(useAtlasStore().selectedAtlasId).toBe(JAPAN)
      expect(entryCodes()).toContain(unchecked)
      expect(useViewStore().activeTerritoryCodes.has(unchecked)).toBe(false)
      expect(toasts()).toEqual([])
    })

    it.each<[string, { change?: (packed: string) => string, atlas?: string }]>([
      ['cut', { change: (packed: string) => packed.slice(0, -20) }],
      ['changed by one character', { change: (packed: string) => `${packed.slice(0, 200)}${packed[200] === 'A' ? 'B' : 'A'}${packed.slice(201)}` }],
      ['empty', { change: () => '' }],
      ['of another atlas', { atlas: FRANCE }],
    ])('opens the default map with a message when it is %s', async (_title, options) => {
      const { file, unchecked } = await japanWithoutFirst()

      expect(await openLinkOf(file, options)).toBe(true)

      expect(useAtlasStore().selectedAtlasId).toBe(options.atlas ?? JAPAN)
      expect(usePresetDefaultsStore().presetId).toBe(options.atlas ? 'france-inhabited-adjusted' : 'japan-inhabited-equal')
      expect(useViewStore().activeTerritoryCodes.has(unchecked)).toBe(!options.atlas)
      expect(toasts()).toEqual(UNREADABLE)
    })

    it('opens the default map with a message when the schema refuses it', async () => {
      const { file } = await japanWithoutFirst()

      expect(await openLinkOf({ ...file, territories: [{ ...file.territories[0]!, layout: {} as never }] })).toBe(true)

      expect(usePresetDefaultsStore().presetId).toBe('japan-inhabited-equal')
      expect(toasts()).toEqual(UNREADABLE)
    })

    it('opens the empty free world with a message', async () => {
      const { file } = await japanWithoutFirst()

      expect(await openLinkOf(file, { atlas: 'world' })).toBe(true)

      expect(entryCodes()).toEqual([])
      expect(toasts()).toEqual(UNREADABLE)
    })

    it.each(['', 'atlantis'])('opens the editor as without link, with a message, for the atlas "%s"', async (atlas) => {
      const { file } = await japanWithoutFirst()

      expect(await openLinkOf(file, { atlas })).toBe(true)

      expect(useAtlasStore().selectedAtlasId).toBe(FRANCE)
      expect(toasts()).toEqual(UNREADABLE)
    })

    it.each([
      ['a link', openLinkOf],
      ['an import', (file: CompositeProjectionConfig) => importIntoApplication(JSON.stringify(file))],
    ])('leaves every command to the territories of %s that the atlas does not declare', async (_title, open) => {
      const { file } = await japanWithoutFirst()
      const [territory] = file.territories
      const codes = ['ZZ-1', 'JP-NOPE', 'ZZ-2', 'JP-NEVER'] as TerritoryCode[]
      const [zone, unknown, uncheckedZone, uncheckedUnknown] = codes.map(code => ({ ...territory!, code, name: code }))
      await open({ ...file, territories: [...file.territories, zone!, unknown!], editor: { ...file.editor, uncheckedTerritories: [uncheckedZone!, uncheckedUnknown!] } })

      for (const code of codes) {
        useCompositionStore().addTerritoryToComposite(code)
        expect(usePresetDefaultsStore().territoryDiffersFromPreset(code, useParameterStore().getTerritoryParameters(code)), code).toBe(false)
        useParameterStore().setTerritoryParameter(code, 'scaleMultiplier', 7)
        useCompositionStore().resetTerritoryToDefaults(code)
        expect(useParameterStore().getTerritoryParameters(code).scaleMultiplier).toBe(territory!.projection.parameters.scaleMultiplier)
      }
    })

    it('checks the territories without shape of a link that holds a proposal', async () => {
      const { file } = await japanWithoutFirst()
      const { bounds: _bounds, ...territory } = file.territories[0]!
      const codes = ['JP-NOPE', 'ZZ-1'] as TerritoryCode[]
      const proposal = { codes: file.territories.map(({ code }) => code), additions: [], arrangement: 'insets-right', scaleMode: 'readable', reasons: {} } satisfies NonNullable<CompositeProjectionConfig['editor']>['proposal']
      await openLinkOf({ ...file, editor: { ...file.editor, proposal, uncheckedTerritories: codes.map(code => ({ ...territory, code })) } })
      expect(usePresetDefaultsStore().proposal).not.toBeNull()

      codes.forEach(code => useCompositionStore().addTerritoryToComposite(code))

      expect([...useViewStore().activeTerritoryCodes]).toEqual(expect.arrayContaining(codes))
    })

    it('gives way to an opening that ends before its decompression', async () => {
      const { file } = await japanWithoutFirst()
      const fragment = `#composition=${await packComposition(JSON.stringify(file))}`
      let release = () => {}
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      const onDecompression = vi.fn()
      vi.stubGlobal('DecompressionStream', class extends TransformStream {
        constructor() {
          super({ transform: () => released })
          onDecompression()
        }
      })
      await startEditor()

      const superseded = useCompositionStore().startMapView(parseSharedLink({ atlas: JAPAN }, fragment))
      await vi.waitFor(() => expect(onDecompression).toHaveBeenCalled())
      expect(await useCompositionStore().startMapView(parseSharedLink({ atlas: FRANCE }))).toBe(true)
      release()

      expect(await superseded).toBe(false)
      expect(useAtlasStore().currentAtlasConfig?.id).toBe(FRANCE)
      expect(entryCodes()).toContain('FR-MET')
      expect(toasts()).toEqual([])
    })
  })

  describe('neighbor countries', () => {
    it('loads the neighbors once at the initialization', async () => {
      await startApplication(FRANCE)
      const loadNeighbors = vi.spyOn(useGeoDataStore(), 'loadNeighbors').mockResolvedValue()

      await useCompositionStore().initializeAtlas()

      expect(loadNeighbors).toHaveBeenCalledTimes(1)
    })
  })

  describe('state left by an initialization', () => {
    it('leaves the parameters, the territories and the canvas of the default preset', async () => {
      await startApplication(FRANCE)
      const config = await readPresetConfig('france-inhabited-adjusted')
      const presetCodes = config.territories.map(({ code }) => code)

      await useCompositionStore().initializeAtlas()

      expect(compositionLeft()).toEqual({
        territoryParameters: {
          ...Object.fromEntries(territoryCodes().map(code => [code, {}])),
          ...extractTerritoryParameters(config),
        },
        activeTerritories: presetCodes,
        canvas: { referenceScale: config.referenceScale, dimensions: config.canvasDimensions },
      })
      expect(reinitializedTerritories()).toEqual(territoryCodes())
    })
  })

  describe('loading states', () => {
    it('keeps the reinitialization flag until the data is preloaded', async () => {
      await startApplication(FRANCE)
      const geoDataStore = useGeoDataStore()
      vi.mocked(geoDataStore.reinitialize).mockRestore()
      vi.spyOn(Cartographer.prototype, 'init').mockResolvedValue(ok(undefined))
      let flagDuringPreload: boolean | undefined
      vi.mocked(geoDataStore.loadAllAtlasData).mockImplementation(async () => {
        flagDuringPreload = geoDataStore.isReinitializing
        return ok(undefined)
      })

      await useCompositionStore().initializeAtlas()

      expect(flagDuringPreload).toBe(true)
      expect(geoDataStore.isReinitializing).toBe(false)
    })

    it('leaves the flag of the latest initialization to it when a superseded one ends', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      const geoDataStore = useGeoDataStore()
      const releases: Array<() => void> = []
      vi.mocked(geoDataStore.loadAllAtlasData).mockImplementation(() => new Promise((resolve) => {
        releases.push(() => resolve(ok(undefined)))
      }))

      const superseded = compositionStore.initializeAtlas()
      await vi.waitFor(() => expect(releases).toHaveLength(1))
      const latest = compositionStore.initializeAtlas()
      await vi.waitFor(() => expect(releases).toHaveLength(2))
      releases[0]!()
      await superseded

      expect(geoDataStore.isReinitializing).toBe(true)

      releases[1]!()
      await latest

      expect(geoDataStore.isReinitializing).toBe(false)
    })
  })

  describe('atlas change', () => {
    it('opens the previous atlas again when the new atlas fails to open', async () => {
      await startApplication(FRANCE)
      const atlasStore = useAtlasStore()
      const loadAtlas = vi.spyOn(atlasStore, 'loadAtlas')
      stubFetchFailingOn('usa')

      await useCompositionStore().selectAtlas('usa' as AtlasId)

      expect(atlasStore.selectedAtlasId).toBe('france')
      expect(atlasStore.currentAtlasConfig?.id).toBe('france')
      expect(loadAtlas.mock.calls.map(([atlasId]) => atlasId)).toEqual(['usa', 'france'])
    })

    it('shows a toast when the new atlas fails to open', async () => {
      await startApplication(FRANCE)
      stubFetchFailingOn('usa')

      await useCompositionStore().selectAtlas('usa' as AtlasId)

      expect(useUIStore().toasts[0]).toMatchObject({
        type: 'error',
        error: {
          code: 'ATLAS_SWITCH_FAILED',
          atlasId: 'usa',
          cause: { code: 'JSON_FILE_NOT_FOUND', path: '/configs/atlases/usa.json' },
        },
      })
    })

    it('shows the error that stays on screen when the previous atlas fails to open too', async () => {
      await startApplication(FRANCE)
      const failure = { code: 'JSON_FILE_NOT_FOUND', path: '/configs/atlases/france.json' } as const
      vi.spyOn(useAtlasStore(), 'loadAtlas').mockResolvedValue(err(failure))

      await useCompositionStore().selectAtlas('usa' as AtlasId)

      expect(useGeoDataStore().error).toEqual(failure)
      expect(useCompositionStore().isEditable).toBe(false)
    })

    it('reads the configuration of the new atlas once', async () => {
      await startApplication(FRANCE)
      const loadJSON = vi.spyOn(JsonFileLoader, 'loadJSON')

      await useCompositionStore().selectAtlas('portugal' as AtlasId)

      expect(useAtlasStore().currentAtlasConfig?.id).toBe('portugal')
      expect(loadJSON.mock.calls.filter(([path]) => path === 'configs/atlases/portugal.json')).toHaveLength(1)
    })
  })

  describe('close selections of atlases', () => {
    function delayAtlas(delays: Record<string, number>, failure?: AtlasConfigError) {
      const atlasStore = useAtlasStore()
      const loadAtlas = atlasStore.loadAtlas
      return vi.spyOn(atlasStore, 'loadAtlas').mockImplementation(async (atlasId) => {
        await new Promise(resolve => setTimeout(resolve, delays[atlasId] ?? 0))
        return failure && atlasId === Object.keys(delays)[0] ? err(failure) : loadAtlas(atlasId)
      })
    }

    it.each([[40, 5], [5, 40]])('opens the last atlas once for each selection, with responses of %i and %i ms', async (first, second) => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      const atlasStore = useAtlasStore()
      const loadAtlas = delayAtlas({ usa: first, europe: second })

      await Promise.all([
        compositionStore.selectAtlas('usa' as AtlasId),
        compositionStore.selectAtlas('europe' as AtlasId),
      ])
      await vi.waitFor(() => expect(useAppStore().state).toBe('ready'))

      expect(loadAtlas.mock.calls.map(([atlasId]) => atlasId)).toEqual(['usa', 'europe'])
      expect(atlasStore.selectedAtlasId).toBe('europe')
      expect(atlasStore.currentAtlasConfig?.id).toBe('europe')
    })

    it('stops before writing the state of the superseded atlas', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      delayAtlas({ usa: 20 })
      const loadPreset = vi.spyOn(PresetLoader, 'loadPreset')

      await Promise.all([
        compositionStore.selectAtlas('usa' as AtlasId),
        compositionStore.selectAtlas('europe' as AtlasId),
      ])

      expect(loadPreset.mock.calls.map(([presetId]) => presetId).filter(presetId => presetId.startsWith('usa'))).toEqual([])
    })

    it('ignores the failure of a superseded initialization', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      delayAtlas({ usa: 20 }, { code: 'JSON_FILE_NOT_FOUND', path: 'usa' })

      await Promise.all([
        compositionStore.selectAtlas('usa' as AtlasId),
        compositionStore.selectAtlas('europe' as AtlasId),
      ])
      await vi.waitFor(() => expect(useAppStore().state).toBe('ready'))

      expect(useUIStore().toasts).toEqual([])
      expect(useGeoDataStore().error).toBeNull()
      expect(useAtlasStore().selectedAtlasId).toBe('europe')
    })
  })

  describe('superseded initialization', () => {
    const FAILURE = err({ code: 'JSON_FILE_NOT_FOUND', path: 'superseded' } as const)

    // Holds the first call of a step of the initialization, and answers with its outcome on release
    function holdOnce<T extends object, K extends keyof T>(target: T, method: K, outcome: () => unknown) {
      let release!: () => void
      const released = new Promise<void>((resolve) => {
        release = resolve
      })
      const spy = (vi.isMockFunction(target[method]) ? target[method] : vi.spyOn(target, method as any)) as any
      spy.mockImplementationOnce(async () => {
        await released
        return outcome()
      })
      return { release, spy }
    }

    const throwNetworkError = () => {
      throw new Error('network')
    }

    const STEPS = [
      ['default preset', () => holdOnce(PresetLoader, 'loadPreset', () => FAILURE)],
      ['failed creation of the cartographer', () => holdOnce(useGeoDataStore(), 'reinitialize', () => FAILURE)],
      ['failed preload', () => holdOnce(useGeoDataStore(), 'loadAllAtlasData', () => FAILURE)],
      ['exception', () => holdOnce(useGeoDataStore(), 'reinitialize', throwNetworkError)],
    ] as const

    it.each(STEPS)('stops at the %s', async (_, hold) => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      const { release, spy } = hold()
      const geoDataStore = useGeoDataStore()
      vi.mocked(geoDataStore.reinitialize).mockClear()
      const firstCalls = spy.mock.calls.length

      const superseded = compositionStore.selectAtlas('portugal' as AtlasId)
      await vi.waitFor(() => expect(spy.mock.calls.length).toBeGreaterThan(firstCalls))
      await compositionStore.selectAtlas('usa' as AtlasId)
      const reinitializeCalls = vi.mocked(geoDataStore.reinitialize).mock.calls.length
      release()
      await superseded
      await vi.waitFor(() => expect(useAppStore().state).toBe('ready'))

      expect(useUIStore().toasts).toEqual([])
      expect(geoDataStore.error).toBeNull()
      expect(useAtlasStore().selectedAtlasId).toBe('usa')
      expect(vi.mocked(geoDataStore.reinitialize).mock.calls).toHaveLength(reinitializeCalls)
    })
  })

  describe('replacement of the composite preset', () => {
    const PROPORTIONAL = createPresetId('france-inhabited-equal')
    const STANDARD = createPresetId('france-departments-equal')

    function exportedTerritories(geoDataStore: ReturnType<typeof useGeoDataStore>) {
      const exported = geoDataStore.exportConfiguration()
      if (!exported.ok) {
        throw new Error(JSON.stringify(exported.error))
      }
      return exported.value.territories
    }

    async function exportAfterPresets(...presetIds: PresetId[]) {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)
      for (const presetId of presetIds) {
        expect(await useCompositionStore().loadPreset({ presetId })).toEqual(ok(undefined))
      }
      return exportedTerritories(geoDataStore)
    }

    it('exports a preset loaded after another as if it were loaded alone', async () => {
      const alone = await exportAfterPresets(STANDARD)

      expect(await exportAfterPresets(PROPORTIONAL, STANDARD)).toEqual(alone)
    })

    it('exports each territory of an imported file that has more territories than the preset', async () => {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)
      const config = await readPresetConfig('france-inhabited-equal')

      expect(await useCompositionStore().importConfiguration(config)).toEqual(ok(undefined))

      expect(exportedTerritories(geoDataStore).map(territory => territory.code).sort())
        .toEqual(config.territories.map(territory => territory.code).sort())
    })

    it('keeps an entry of an imported file whose code the atlas does not declare, with the bounds of the file', async () => {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)
      const config = await readPresetConfig('france-inhabited-equal')
      const bounds: [[number, number], [number, number]] = [[-30, 10], [-29, 11]]
      config.territories.push({ ...structuredClone(config.territories[1]!), code: 'FR-XX', name: 'Free zone', bounds })

      expect(await useCompositionStore().importConfiguration(config)).toEqual(ok(undefined))

      const composite = geoDataStore.cartographer!.customComposite!
      composite.build(960, 500)
      expect(composite.getSubProjectionData('FR-XX')?.bounds).toEqual(bounds)
      expect(exportedTerritories(geoDataStore).find(territory => territory.code === 'FR-XX')).toMatchObject({ name: 'Free zone', bounds })

      useViewStore().removeTerritoryFromComposite('FR-XX' as TerritoryCode)
      useCompositionStore().addTerritoryToComposite('FR-XX' as TerritoryCode)
      expect(useCompositionEntriesStore().entries.find(({ code }) => code === 'FR-XX')).toEqual({ code: 'FR-XX', name: 'Free zone', bounds })
    })

    it('exports the checked territories only', async () => {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)
      const viewStore = useViewStore()
      const [unchecked] = viewStore.activeTerritoryCodes
      useCompositionStore().addTerritoryToComposite('FR-TF' as TerritoryCode)
      viewStore.removeTerritoryFromComposite('FR-TF' as TerritoryCode)
      viewStore.removeTerritoryFromComposite(unchecked!)

      expect(exportedTerritories(geoDataStore).map(territory => territory.code).sort())
        .toEqual([...viewStore.activeTerritoryCodes].sort())
    })

    it('keeps no territory of the previous preset after an import', async () => {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)
      const config = await readPresetConfig('france-departments-equal')

      await useCompositionStore().importConfiguration(config)

      expect(exportedTerritories(geoDataStore)).toHaveLength(config.territories.length)
    })
  })

  describe('import and preset of the same file', () => {
    async function leftBy(apply: (compositionStore: CompositionStore) => Promise<unknown>) {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      expect(await apply(useCompositionStore())).toEqual(ok(undefined))
      return { composition: compositionLeft(), presetValues: { ...usePresetDefaultsStore().presetParameters } }
    }

    async function leftByImportAndByPreset() {
      const config = await readPresetConfig('france-inhabited-equal')
      return {
        config,
        imported: await leftBy(compositionStore => compositionStore.importConfiguration(config)),
        preset: await leftBy(compositionStore => compositionStore.loadPreset({ presetId: createPresetId('france-inhabited-equal') })),
      }
    }

    it('leaves the same territory parameters, active territories and canvas', async () => {
      const { config, imported, preset } = await leftByImportAndByPreset()

      expect(imported.composition).toEqual(preset.composition)
      expect(imported.composition.activeTerritories).toEqual(config.territories.map(({ code }) => code))
    })

    it('leaves the same preset values', async () => {
      const { imported, preset } = await leftByImportAndByPreset()

      expect(imported.presetValues).toEqual(preset.presetValues)
    })

    it('leaves out a key of the imported file that the parameter registry does not hold', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const config = await readPresetConfig('france-departments-equal')
      const [territory] = config.territories
      Object.assign(territory!.projection.parameters, { tilt: 30 })

      expect(await useCompositionStore().importConfiguration(config)).toEqual(ok(undefined))

      expect(useParameterStore().getTerritoryParameters(territory!.code as TerritoryCode)).not.toHaveProperty('tilt')
    })
  })

  describe('display options', () => {
    it.each<[string, (compositionStore: CompositionStore) => Promise<void>]>([
      ['a composite preset', async (compositionStore) => {
        expect(await compositionStore.loadPreset({ presetId: createPresetId('france-departments-equal') })).toEqual(ok(undefined))
      }],
      ['an import', async (compositionStore) => {
        expect(await compositionStore.importConfiguration(await readPresetConfig('france-departments-equal'))).toEqual(ok(undefined))
      }],
      ['an atlas change', async (compositionStore) => {
        await compositionStore.selectAtlas('portugal' as AtlasId)
        expect(useAtlasStore().currentAtlasConfig?.id).toBe('portugal')
      }],
    ])('keeps the options chosen by the user after %s', async (_action, act) => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const uiStore = useUIStore()
      uiStore.showGraticule = true
      uiStore.showCompositionBorders = false
      uiStore.showMapLimits = false

      await act(useCompositionStore())

      expect([uiStore.showGraticule, uiStore.showCompositionBorders, uiStore.showMapLimits]).toEqual([true, false, false])
    })
  })

  describe('preset of a previous selection', () => {
    function holdPreset() {
      let release!: () => void
      const held = new Promise<void>((resolve) => {
        release = resolve
      })
      const load = PresetLoader.loadPreset
      vi.spyOn(PresetLoader, 'loadPreset').mockImplementationOnce(async (presetId) => {
        await held
        return load(presetId)
      })
      return release
    }

    const PRESET = createPresetId('france-inhabited-equal')

    it('drops a preset that arrives after a change of atlas', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      const release = holdPreset()

      const loading = compositionStore.loadPreset({ presetId: PRESET })
      await compositionStore.selectAtlas('portugal' as AtlasId)
      const territories = [...useViewStore().activeTerritoryCodes]
      release()

      expect(await loading).toEqual(ok(undefined))
      expect([...useViewStore().activeTerritoryCodes]).toEqual(territories)
    })

    it('keeps the application ready when a load of the previous atlas fails', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      vi.mocked(useGeoDataStore().loadAllAtlasData).mockImplementationOnce(async () => {
        await compositionStore.selectAtlas('europe' as AtlasId)
        throw new Error('network')
      })

      const result = await compositionStore.loadPreset({ presetId: PRESET })

      expect(result).toEqual(ok(undefined))
      await vi.waitFor(() => expect(useAppStore().state).toBe('ready'))
    })

    it('keeps the application ready when the data of the previous atlas answers with a failure', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      vi.mocked(useGeoDataStore().loadAllAtlasData).mockImplementationOnce(async () => {
        await compositionStore.selectAtlas('europe' as AtlasId)
        return err({ code: 'JSON_FILE_NOT_FOUND', path: 'previous' })
      })

      const result = await compositionStore.loadPreset({ presetId: PRESET })

      expect(result).toEqual(ok(undefined))
      await vi.waitFor(() => expect(useAppStore().state).toBe('ready'))
    })

    it('ignores the failed data of an import when the atlas changed', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      vi.mocked(useGeoDataStore().loadAllAtlasData).mockImplementationOnce(async () => {
        await compositionStore.selectAtlas('europe' as AtlasId)
        return err({ code: 'JSON_FILE_NOT_FOUND', path: 'previous' })
      })

      const result = await compositionStore.importConfiguration(
        JSON.parse(await readFile('configs/presets/france/france-inhabited-equal.json', 'utf8')) as CompositeProjectionConfig,
      )

      expect(result).toEqual(ok(undefined))
    })

    it('ignores the failure of an import when the atlas changed', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      vi.mocked(useGeoDataStore().loadAllAtlasData).mockImplementationOnce(async () => {
        await compositionStore.selectAtlas('europe' as AtlasId)
        throw new Error('network')
      })

      const result = await compositionStore.importConfiguration({
        ...(JSON.parse(await readFile('configs/presets/france/france-inhabited-equal.json', 'utf8')) as object),
      } as CompositeProjectionConfig)

      expect(result).toEqual(ok(undefined))
    })
  })

  describe('loadPreset', () => {
    it('fails when the preset does not load', async () => {
      await startApplication(FRANCE)
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId: 'nonexistent' }))

      const result = await useCompositionStore().loadPreset({ presetId: createPresetId('nonexistent') })

      expect(result).toEqual(err({ code: 'PRESET_UNKNOWN', presetId: 'nonexistent' }))
    })

    it('names every rule that the preset breaks', async () => {
      await startApplication(FRANCE)
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({
        code: 'PRESET_INVALID',
        presetId: 'france-departments-equal',
        issues: [
          { code: 'PRESET_PROJECTION_UNKNOWN', territory: 'FR-MET', projectionId: 'flat-earth' },
          { code: 'PRESET_POSITIONING_REQUIRED', territory: 'FR-GP' },
        ],
      }))

      const result = await useCompositionStore().loadPreset({ presetId: createPresetId('france-departments-equal') })

      expect(result).toEqual(err({
        code: 'PRESET_INVALID',
        presetId: 'france-departments-equal',
        issues: [
          { code: 'PRESET_PROJECTION_UNKNOWN', territory: 'FR-MET', projectionId: 'flat-earth' },
          { code: 'PRESET_POSITIONING_REQUIRED', territory: 'FR-GP' },
        ],
      }))
    })
  })

  describe('readConfigurationFile', () => {
    function frenchPresetFile(): File {
      const { json } = readPresetFiles().find(({ id }) => id === 'france-departments-equal')!
      return new File([json], 'france-departments-equal.json')
    }

    it('reads a file of the current atlas', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()

      const result = await useCompositionStore().readConfigurationFile(frenchPresetFile())

      expect(result.ok).toBe(true)
    })

    it('fails while the atlas configuration is not loaded', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      useAtlasStore().currentAtlasConfig = undefined

      const result = await useCompositionStore().readConfigurationFile(frenchPresetFile())

      expect(result).toEqual(err({ code: 'IMPORT_ATLAS_NOT_LOADED' }))
    })

    it('fails during an opening, though the configuration of the atlas is loaded', async () => {
      await startApplication(FRANCE)
      const opening = useCompositionStore().initializeAtlas()

      const result = await useCompositionStore().readConfigurationFile(frenchPresetFile())
      await opening

      expect(result).toEqual(err({ code: 'IMPORT_ATLAS_NOT_LOADED' }))
    })

    it('fails while another atlas is loading', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const atlasStore = useAtlasStore()
      atlasStore.currentAtlasConfig = { ...atlasStore.currentAtlasConfig!, id: 'portugal' }

      const result = await useCompositionStore().readConfigurationFile(frenchPresetFile())

      expect(result).toEqual(err({ code: 'IMPORT_ATLAS_NOT_LOADED' }))
    })

    it('refuses a file of another atlas', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const { json } = readPresetFiles().find(({ atlasId, type }) => atlasId === 'portugal' && type === 'composite-custom')!

      const result = await useCompositionStore().readConfigurationFile(new File([json], 'portugal.json'))

      expect(result).toEqual(err({ code: 'IMPORT_ATLAS_MISMATCH', importedAtlasId: 'portugal', currentAtlasId: 'france' }))
    })
  })

  describe('addTerritoryToComposite', () => {
    const SOUTHERN_LANDS = 'FR-TF' as TerritoryCode
    const METROPOLE = 'FR-MET' as TerritoryCode

    it('gives a territory outside the preset the entry of the catalogue, at its place in the order of the catalogue', async () => {
      const ALEUTIANS = 'US-ALEU' as TerritoryCode
      await openAtlasWithCartographer('usa' as AtlasId)

      useCompositionStore().addTerritoryToComposite(ALEUTIANS)

      expect(entryCodes()).toEqual(['US-CONT', 'US-AK', 'US-ALEU', 'US-HI', 'US-PR', 'US-GU', 'US-AS'])
      expect(useCompositionEntriesStore().entries.find(({ code }) => code === ALEUTIANS)).toEqual(catalogueEntry(ALEUTIANS))
    })

    it('keeps the entry of a territory unchecked then checked again, and asks for a render each time', async () => {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)
      const entries = [...useCompositionEntriesStore().entries]
      // The bounds of the preset differ from those of the catalogue
      expect(entries.find(({ code }) => code === METROPOLE)!.bounds).not.toEqual(catalogueEntry(METROPOLE).bounds)
      const { renderKey } = geoDataStore
      useCompositionStore().removeTerritoryFromComposite(METROPOLE)

      expect(useCompositionEntriesStore().entries).toEqual(entries)
      expect(useViewStore().activeTerritoryCodes.has(METROPOLE)).toBe(false)
      expect(geoDataStore.renderKey).toBe(renderKey + 1)

      useCompositionStore().addTerritoryToComposite(METROPOLE)

      expect(useCompositionEntriesStore().entries).toEqual(entries)
      expect(geoDataStore.renderKey).toBe(renderKey + 2)
    })

    it('gives the default parameters to a territory outside the preset, and a sub-projection to the cartographer of the initialization', async () => {
      const geoDataStore = await openAtlasWithCartographer(FRANCE)

      useCompositionStore().addTerritoryToComposite(SOUTHERN_LANDS)

      expect(useParameterStore().getTerritoryParameters(SOUTHERN_LANDS)).toEqual({
        projectionId: FALLBACK_PROJECTION_ID,
        center: useAtlasStore().territoryCenter(SOUTHERN_LANDS),
        translateOffset: [0, 0],
        scaleMultiplier: 1,
      })
      expect(useViewStore().activeTerritoryCodes.has(SOUTHERN_LANDS)).toBe(true)
      geoDataStore.cartographer!.customComposite!.build(960, 500)
      expect(geoDataStore.cartographer!.customComposite!.getSubProjectionData(SOUTHERN_LANDS)).toBeDefined()
    })

    it('keeps the parameters of a territory that has a projection', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const [code] = useViewStore().activeTerritoryCodes
      const parameters = useParameterStore().getTerritoryParameters(code!)
      useCompositionStore().removeTerritoryFromComposite(code!)

      useCompositionStore().addTerritoryToComposite(code!)

      expect(useParameterStore().getTerritoryParameters(code!)).toEqual(parameters)
    })
  })

  describe('entries of the composition', () => {
    const JAPAN = 'japan' as AtlasId

    async function defaultPresetEntries(file: string) {
      return compositionStateFromConfig(await readPresetConfig(file)).entries
    }

    it('gives an entry to each active code', async () => {
      await openAtlasWithCartographer(FRANCE)
      const expectEveryActiveCodeHasAnEntry = () => expect(entryCodes()).toEqual(expect.arrayContaining([...useViewStore().activeTerritoryCodes]))

      useCompositionStore().addTerritoryToComposite('FR-TF' as TerritoryCode)
      expectEveryActiveCodeHasAnEntry()

      useCompositionStore().resetTransforms()
      expectEveryActiveCodeHasAnEntry()
    })

    it('holds the entries of the default preset after an initialization', async () => {
      await startApplication(FRANCE)

      await useCompositionStore().initializeAtlas()

      expect(useCompositionEntriesStore().entries).toEqual(await defaultPresetEntries('france-inhabited-adjusted'))
    })

    it('replaces the entries of the previous atlas with those of the default preset of the new atlas', async () => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()

      await useCompositionStore().selectAtlas(JAPAN)

      const config = JSON.parse(await readFile('configs/presets/japan/japan-inhabited-equal.json', 'utf8')) as CompositeProjectionConfig
      expect(useCompositionEntriesStore().entries).toEqual(compositionStateFromConfig(config).entries)
    })

    it('holds the entries of an imported file, in the order of the file', async () => {
      await openAtlasWithCartographer(FRANCE)
      const config = await readPresetConfig('france-inhabited-equal')

      expect(await useCompositionStore().importConfiguration(config)).toEqual(ok(undefined))

      expect(useCompositionEntriesStore().entries).toEqual(compositionStateFromConfig(config).entries)
    })
  })

  describe('resetTransforms', () => {
    it('gives each territory the parameters of the preset again', async () => {
      await startApplication(FRANCE)
      const compositionStore = useCompositionStore()
      await compositionStore.initializeAtlas()
      const parameterStore = useParameterStore()
      const presetParameters = { ...usePresetDefaultsStore().presetParameters }
      const presetCodes = Object.keys(presetParameters) as TerritoryCode[]
      presetCodes.forEach(code => parameterStore.setTerritoryTranslation(code, 'x', 999))

      compositionStore.resetTransforms()

      expect(Object.fromEntries(presetCodes.map(code => [code, parameterStore.getTerritoryParameters(code)])))
        .toEqual(presetParameters)
    })
  })

  describe('startMapView', () => {
    it('writes the error of the geographic data in the geoData store', async () => {
      const geoDataStore = await startMapViewWithMissingFile('/data/')

      expect(geoDataStore.error).toEqual({ code: 'JSON_FILE_NOT_FOUND', path: '/data/france-territories-10m.json' })
      expect(geoDataStore.isReinitializing).toBe(false)
    })

    it('keeps the rules that an invalid default preset breaks', async () => {
      await startApplication(FRANCE)
      const failure: PresetError = {
        code: 'PRESET_INVALID',
        presetId: 'france-departments-equal',
        issues: [{ code: 'PRESET_PROJECTION_UNKNOWN', territory: null, projectionId: 'flat-earth' }],
      }
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err(failure))

      await useCompositionStore().startMapView()

      expect(useGeoDataStore().error).toEqual(failure)
    })

    it('writes the failure of the default preset in the geoData store', async () => {
      const geoDataStore = await startMapViewWithMissingFile('/presets/')

      expect(geoDataStore.error).toEqual({ code: 'JSON_FILE_NOT_FOUND', path: expect.stringContaining('/presets/') })
    })
  })
})

describe('traced zones in an atlas', () => {
  const ALPS = [[5, 43.5], [16, 48.5]] as [[number, number], [number, number]]
  const ICELAND = [[-25, 63], [-13, 67]] as [[number, number], [number, number]]
  const MADAGASCAR = [[43, -26], [51, -11.5]] as [[number, number], [number, number]]

  async function openFrance() {
    await openCompositeWithContours(FRANCE)
    return useCompositionStore()
  }

  it('gives each zone the next code, after the largest number', async () => {
    const compositionStore = await openFrance()
    const codes = [ALPS, ICELAND, MADAGASCAR].map(bounds => compositionStore.addZone(bounds))
    compositionStore.removeZone(codes[1]!)

    expect(codes).toEqual(['ZZ-1', 'ZZ-2', 'ZZ-3'])
    expect(compositionStore.addZone(ICELAND)).toBe('ZZ-4')
  })

  it('removes the entry, the active code, the parameters and the reference of a zone', async () => {
    const compositionStore = await openFrance()
    const code = compositionStore.addZone(ALPS)
    compositionStore.removeZone(code)

    expect(useCompositionEntriesStore().hasEntry(code)).toBe(false)
    expect(useViewStore().activeTerritoryCodes.has(code)).toBe(false)
    expect(useParameterStore().getTerritoryProjection(code)).toBeFalsy()
    expect(code in usePresetDefaultsStore().presetParameters).toBe(false)
  })

  it('refuses a zone during the initialization of an atlas', async () => {
    const compositionStore = await openFrance()
    const initialization = compositionStore.initializeAtlas()

    expect(compositionStore.isInitializing).toBe(true)
    expect(() => compositionStore.addZone(ALPS)).toThrow()
    await initialization
    expect(compositionStore.isInitializing).toBe(false)
  })

  it('renames a zone in its entry', async () => {
    const compositionStore = await openFrance()
    const code = compositionStore.addZone(ALPS)
    compositionStore.renameZone(code, 'Alpes')

    expect(useCompositionEntriesStore().entries.find(entry => entry.code === code)?.name).toBe('Alpes')
    expect(buildApplicationComposite(FRANCE).exportToJSON().territories.find(territory => territory.code === code)?.name).toBe('Alpes')
  })

  it('writes the zones at the head of the entries, in their order, and a checked territory after them', async () => {
    const compositionStore = await openFrance()
    const [first, second] = [ALPS, ICELAND].map(bounds => compositionStore.addZone(bounds))
    const unchecked = useAtlasStore().territoryCodes.find(code => !useViewStore().activeTerritoryCodes.has(code))!
    compositionStore.addTerritoryToComposite(unchecked)
    const codes = useCompositionEntriesStore().entries.map(({ code }) => code)

    expect(codes.slice(0, 2)).toEqual([first, second])
    expect(codes.indexOf(unchecked)).toBeGreaterThan(1)
  })

  it('keeps a zone active with the parameters of its placement after the reset of every territory', async () => {
    const compositionStore = await openFrance()
    const code = compositionStore.addZone(ALPS)
    const placed = useParameterStore().getTerritoryParameters(code)
    useParameterStore().setTerritoryParameter(code, 'scaleMultiplier', 3)
    compositionStore.resetTransforms()

    expect(useViewStore().activeTerritoryCodes.has(code)).toBe(true)
    expect(useCompositionEntriesStore().hasEntry(code)).toBe(true)
    expect(useParameterStore().getTerritoryParameters(code)).toEqual(placed)
  })
})

describe('the inset of a territory', () => {
  const PARIS_REGION = [[1.45, 48.12], [3.56, 49.24]] as [[number, number], [number, number]]
  const rectOf = (code: TerritoryCode) => frameRect(useParameterStore().getTerritoryParameters(code), useProjectionStore().canvasDimensions!)!

  it('goes beside the frames, half as high as the canvas, which widens and keeps the frames at their place', async () => {
    await openCompositeWithContours(FRANCE)
    const codes = [...useViewStore().activeTerritoryCodes]
    const { width, height } = useProjectionStore().canvasDimensions!
    const before = codes.map(rectOf)
    const inset = useCompositionStore().addZone(PARIS_REGION)
    const rect = rectOf(inset)

    const canvas = useProjectionStore().canvasDimensions!
    expect(canvas.height).toBe(height)
    expect(canvas.width).toBeGreaterThan(width)
    expect(codes.map(rectOf)).toEqual(before)
    expect(rect.left).toBeGreaterThan(Math.max(...before.map(({ right }) => right)))
    expect(rect.right).toBeLessThanOrEqual(canvas.width)
    expect(Math.max(rect.right - rect.left, rect.bottom - rect.top)).toBeGreaterThan(height * 0.45)
    expect(useCompositionStore().differsFromReference).toBe(false)
  })

  it('takes the next free half of the added column, and keeps the frames after a reset', async () => {
    await openCompositeWithContours(FRANCE)
    const compositionStore = useCompositionStore()
    const [first, second] = [PARIS_REGION, [[4, 43], [7, 45]] as typeof PARIS_REGION].map(bounds => compositionStore.addZone(bounds))
    const codes = [...useViewStore().activeTerritoryCodes]
    const placed = codes.map(rectOf)
    const canvas = useProjectionStore().canvasDimensions
    compositionStore.resetTransforms()
    compositionStore.resetCanvas()

    expect(rectOf(second!).left).toBeCloseTo(rectOf(first!).left, -2)
    expect(rectOf(second!).top).toBeGreaterThanOrEqual(canvas!.height / 2)
    expect(codes.map(rectOf)).toEqual(placed)
    expect(useProjectionStore().canvasDimensions).toEqual(canvas)
  })

  it.each<[string, (typeof PARIS_REGION)[]]>([
    ['usa', [[[-75, 40], [-72, 42]], [[-123, 36], [-120, 39]], [[-100, 30], [-97, 33]]]],
    ['portugal', [[[-9.4, 38.4], [-8.6, 39]], [[-8.8, 41], [-8.2, 41.6]], [[-9, 37], [-8, 37.6]], [[-7.8, 41], [-7, 41.8]], [[-8, 39], [-7.4, 40]]]],
  ])('never puts an inset over another one in the atlas %s', async (atlas, boxes) => {
    await openCompositeWithContours(atlas as AtlasId)
    const rects = boxes.map(box => useCompositionStore().addZone(box)).map(rectOf)

    expect(rects.filter((rect, index) => rects.slice(index + 1).some(other => rectsOverlap(rect, other)))).toEqual([])
  })

  it('keeps the changes, the unchecked territories, the zones of the layout, the preset and the state of the reset', async () => {
    await openCompositeWithContours('europe' as AtlasId)
    const compositionStore = useCompositionStore()
    const [changed, unchecked] = [...useViewStore().activeTerritoryCodes].filter(code => !isZoneCode(code))
    const reference = { changed: rectOf(changed!), unchecked: rectOf(unchecked!) }
    const { layoutZoneCodes } = useCompositionEntriesStore()
    const { presetId } = usePresetDefaultsStore()
    const { width } = useProjectionStore().canvasDimensions!
    useParameterStore().setTerritoryParameter(changed!, 'translateOffset', [40, 40])
    compositionStore.removeTerritoryFromComposite(unchecked!)
    const moved = rectOf(changed!)
    compositionStore.addZone([[12, 36.5], [16, 38.5]])

    expect(useProjectionStore().canvasDimensions!.width).toBeGreaterThan(width)
    expect(layoutZoneCodes).not.toEqual([])
    expect(useCompositionEntriesStore().layoutZoneCodes).toEqual(layoutZoneCodes)
    expect(usePresetDefaultsStore().presetId).toBe(presetId)
    expect(useViewStore().activeTerritoryCodes.has(unchecked!)).toBe(false)
    expect(rectOf(changed!)).toEqual(moved)
    expect(compositionStore.differsFromReference).toBe(true)
    compositionStore.resetTransforms()
    expect(rectOf(changed!)).toEqual(reference.changed)
    expect(rectOf(unchecked!)).toEqual(reference.unchecked)
  })

  it('enters the proposal that places the territories', async () => {
    await openCompositeWithContours(FRANCE)
    const compositionStore = useCompositionStore()
    compositionStore.startProposal(['FR-MET', 'FR-GP'] as TerritoryCode[], { arrangement: 'insets-right', scaleMode: 'readable' })
    const inset = compositionStore.addZone(PARIS_REGION)

    expect(usePresetDefaultsStore().proposal!.additions).toEqual([inset])
    expect(compositionStore.differsFromReference).toBe(false)
  })
})

describe('the free world', () => {
  const WORLD = 'world' as AtlasId

  it('opens the atlas world, empty, with the default canvas', async () => {
    const geoDataStore = await openFreeWorldWithCartographer()

    expect(useAtlasStore().selectedAtlasId).toBe(WORLD)
    expect(useCompositionEntriesStore().entries).toEqual([])
    expect(useViewStore().activeTerritoryCodes.size).toBe(0)
    expect(useProjectionStore().canvasDimensions).toEqual({ width: 960, height: 500 })
    expect(geoDataStore.canImport).toBe(true)
    expect(geoDataStore.exportConfiguration()).toMatchObject({ ok: false, error: { code: 'EXPORT_NO_TERRITORY' } })
  })

  it.each([
    ['without view', { atlas: 'world' }],
    ['with a removed view', { atlas: 'world', view: 'unified' }],
  ])('opens the free world from a link of the atlas world %s', async (_title, query) => {
    await startApplication(FRANCE)
    await useCompositionStore().startMapView(parseSharedLink(query))

    expect(useAtlasStore().selectedAtlasId).toBe(WORLD)
    expect(useCompositionEntriesStore().entries).toEqual([])
  })

  it.each(['split', 'built-in-composite', 'unified'])('opens the default layout of the atlas from a link of the %s view', async (view) => {
    await startApplication(FRANCE)
    await useCompositionStore().startMapView(parseSharedLink({ atlas: 'france', view }))

    expect(useCompositionEntriesStore().entries.map(({ code }) => code)).toContain('FR-MET')
  })

  it('opens from a link of the free world, and again from a link without atlas while the stores hold it', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().startMapView(parseSharedLink({ atlas: 'world', view: 'composite-custom' }))
    expect(useAtlasStore().selectedAtlasId).toBe(WORLD)
    expect(useCompositionEntriesStore().entries).toEqual([])
    expect(useViewStore().activeTerritoryCodes.size).toBe(0)
    expect(useProjectionStore().canvasDimensions).toEqual({ width: 960, height: 500 })

    await useCompositionStore().startMapView(parseSharedLink({}))
    expect(useAtlasStore().selectedAtlasId).toBe(WORLD)
  })

  it('opens the free world when the atlas world is selected from france', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()

    await useCompositionStore().selectAtlas(WORLD)

    expect(useAtlasStore().selectedAtlasId).toBe(WORLD)
    expect(useCompositionEntriesStore().entries).toEqual([])
  })

  it('restores the previous atlas when the free world fails to open', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    vi.spyOn(useGeoDataStore(), 'reinitialize').mockResolvedValueOnce(err({ code: 'GEO_DATA_LOAD_FAILED', reason: 'offline' } as never))
    await useCompositionStore().openFreeWorld()

    expect(useAtlasStore().selectedAtlasId).toBe(FRANCE)
    expect(useUIStore().toasts.at(-1)).toMatchObject({ error: { code: 'ATLAS_SWITCH_FAILED' } })
  })

  it('reopens an empty free world when another atlas fails to open from it', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    vi.spyOn(useGeoDataStore(), 'reinitialize').mockResolvedValueOnce(err({ code: 'GEO_DATA_LOAD_FAILED', reason: 'offline' } as never))
    await useCompositionStore().selectAtlas(FRANCE)

    expect(useAtlasStore().selectedAtlasId).toBe(WORLD)
    expect(useCompositionEntriesStore().entries).toEqual([])
  })
})

describe('the count of the openings and of the applied presets', () => {
  const JAPAN = 'japan' as AtlasId

  // Other tests of this file leave a saved composition
  beforeEach(() => localStorage.clear())

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  function spyOnCounts() {
    const telemetryStore = useTelemetryStore()
    return {
      openings: vi.spyOn(telemetryStore, 'countOpening'),
      actions: vi.spyOn(telemetryStore, 'countAction'),
    }
  }

  it.each([
    ['default', {}, FRANCE, 'france-inhabited-adjusted'],
    ['link', { atlas: 'japan' }, JAPAN, 'japan-inhabited-equal'],
  ] as const)('gives the origin %s to the opening of the address', async (via, query, atlasId, presetId) => {
    await startApplication(FRANCE)
    const { openings } = spyOnCounts()

    await useCompositionStore().startMapView(parseSharedLink(query))

    expect(openings.mock.calls).toEqual([[via, { atlasId, presetId }]])
  })

  it('gives the origin saved to a resumed composition, and default to one that the editor refuses', async () => {
    await startEditor(JAPAN)
    await useCompositionStore().startMapView(parseSharedLink({ atlas: 'japan' }))
    useParameterStore().setTerritoryParameter('JP-MAIN' as TerritoryCode, 'scaleMultiplier', 2)
    useSavedCompositionStore().save()
    const text = localStorage.getItem(SAVED_COMPOSITION_KEY)!

    await startEditor(FRANCE)
    const resumed = spyOnCounts()
    await useCompositionStore().startMapView()
    expect(resumed.openings.mock.calls.map(([via, { atlasId }]) => [via, atlasId])).toEqual([['saved', JAPAN]])

    localStorage.setItem(SAVED_COMPOSITION_KEY, JSON.stringify({ ...JSON.parse(text), unknown: true }))
    await startEditor(FRANCE)
    const refused = spyOnCounts()
    await useCompositionStore().startMapView()
    expect(refused.openings.mock.calls.map(([via, { atlasId }]) => [via, atlasId])).toEqual([['default', JAPAN]])
  })

  it('counts a chosen atlas and the free world, which has no preset', async () => {
    await startApplication(FRANCE)
    const { openings } = spyOnCounts()

    await useCompositionStore().selectAtlas(JAPAN)
    await useCompositionStore().openFreeWorld()

    expect(openings.mock.calls).toEqual([
      ['choice', { atlasId: JAPAN, presetId: 'japan-inhabited-equal' }],
      ['choice', { atlasId: 'world', presetId: null }],
    ])
  })

  it('counts neither a failed choice nor the restoration of the previous atlas', async () => {
    await startApplication(FRANCE)
    const { openings } = spyOnCounts()
    stubFetchFailingOn('usa')

    await useCompositionStore().selectAtlas('usa' as AtlasId)

    expect(useAtlasStore().selectedAtlasId).toBe(FRANCE)
    expect(openings).not.toHaveBeenCalled()
  })

  it('counts the last one of two close openings', async () => {
    await startApplication(FRANCE)
    const { openings } = spyOnCounts()

    await Promise.all([
      useCompositionStore().selectAtlas('usa' as AtlasId),
      useCompositionStore().selectAtlas(JAPAN),
    ])

    expect(openings.mock.calls.map(([via, { atlasId }]) => [via, atlasId])).toEqual([['choice', JAPAN]])
  })

  it('counts an applied preset, and none after a failure or a change of atlas', async () => {
    await startApplication(FRANCE)
    const { actions } = spyOnCounts()
    const presetId = createPresetId('france-inhabited-equal')

    await useCompositionStore().loadPreset({ presetId })
    expect(actions.mock.calls).toEqual([[{ name: 'preset-applied' }, { atlasId: FRANCE, presetId }]])

    vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId }))
    await useCompositionStore().loadPreset({ presetId })
    await Promise.all([useCompositionStore().loadPreset({ presetId }), useCompositionStore().selectAtlas(JAPAN)])
    expect(actions).toHaveBeenCalledTimes(1)
  })
})

describe('the report of the unexpected errors', () => {
  const unexpected = new Error('Unexpected')

  afterEach(() => vi.restoreAllMocks())

  it('reports an exception of an opening, of a preset and of an import, and not a precise failure', async () => {
    await startApplication(FRANCE)
    const { initializeAtlas, loadPreset, importConfiguration } = useCompositionStore()
    const presetId = createPresetId('france-inhabited-equal')
    const reportError = vi.spyOn(useTelemetryStore(), 'reportError').mockImplementation(() => undefined)

    vi.spyOn(useGeoDataStore(), 'reinitialize').mockRejectedValueOnce(unexpected)
    expect(await initializeAtlas()).toMatchObject({ error: { code: 'INITIALIZATION_FAILED' } })
    expect(reportError.mock.calls).toEqual([[unexpected]])

    vi.spyOn(useParameterStore(), 'clearAll').mockImplementation(() => {
      throw unexpected
    })
    expect(await loadPreset({ presetId })).toMatchObject({ error: { code: 'PRESET_APPLICATION_FAILED' } })
    expect(await importConfiguration({} as CompositeProjectionConfig)).toMatchObject({ error: { code: 'IMPORT_APPLICATION_FAILED' } })
    expect(reportError.mock.calls).toEqual([[unexpected], [unexpected], [unexpected]])

    vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId }))
    await loadPreset({ presetId })
    expect(reportError).toHaveBeenCalledTimes(3)
  })
})

describe('per-parameter reset', () => {
  const MET = 'FR-MET' as TerritoryCode
  const GP = 'FR-GP' as TerritoryCode

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('restores a single parameter while preserving edits to other parameters', async () => {
    await openAtlasWithCartographer(FRANCE)
    const compositionStore = useCompositionStore()
    const parameterStore = useParameterStore()
    const reference = { ...parameterStore.getTerritoryParameters(MET) }

    parameterStore.setTerritoryParameter(MET, 'scaleMultiplier', 2.5)
    parameterStore.setTerritoryParameter(MET, 'translateOffset', [42, -18])
    parameterStore.setTerritoryParameter(MET, 'parallels', [40, 52])
    parameterStore.setTerritoryParameter(MET, 'pixelClipExtent', [-200, -180, 200, 180])
    parameterStore.setTerritoryParameter(MET, 'precision', 0.5)

    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'scaleMultiplier')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'translateOffset')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'parallels')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'pixelClipExtent')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'precision')).toBe(true)

    compositionStore.resetTerritoryParameter(MET, 'scaleMultiplier')
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'scaleMultiplier')).toBe(false)
    expect(parameterStore.getTerritoryParameters(MET).scaleMultiplier).toBe(reference.scaleMultiplier)
    expect(parameterStore.getTerritoryParameters(MET).translateOffset).toEqual([42, -18])

    compositionStore.resetTerritoryParameter(MET, 'precision')
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'precision')).toBe(false)
    expect(parameterStore.getTerritoryParameters(MET).precision).toBeUndefined()

    compositionStore.resetTerritoryParameter(MET, 'translateOffset')
    compositionStore.resetTerritoryParameter(MET, 'parallels')
    compositionStore.resetTerritoryParameter(MET, 'pixelClipExtent')
    expect(parameterStore.getTerritoryParameters(MET)).toEqual(reference)
    expect(compositionStore.differsFromReference).toBe(false)
  })

  it('restores rotate and center cleanly while preserving rotate/center coupling across independent edits and roll', async () => {
    await openAtlasWithCartographer(FRANCE)
    const compositionStore = useCompositionStore()
    const parameterStore = useParameterStore()
    const reference = { ...parameterStore.getTerritoryParameters(MET) }

    parameterStore.setTerritoryParameters(MET, { rotate: [-12, 0, 0], center: [0, 50] })
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'rotate')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'center')).toBe(true)

    compositionStore.resetTerritoryParameter(MET, 'rotate')
    expect(parameterStore.getTerritoryParameters(MET).rotate).toEqual(reference.rotate)
    expect(parameterStore.getTerritoryParameters(MET).center).toEqual([0, 50])
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'rotate')).toBe(false)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'center')).toBe(true)

    compositionStore.resetTerritoryParameter(MET, 'center')
    expect(parameterStore.getTerritoryParameters(MET).center).toEqual(reference.center)
    expect(compositionStore.differsFromReference).toBe(false)

    const { updatePositioningAxis } = await import('@/core/positioning')
    const rolled = updatePositioningAxis(parameterStore.getEffectiveParameters(MET), 'rotate', 2, 20)
    parameterStore.setTerritoryParameters(MET, rolled)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'rotate')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(MET, 'center')).toBe(true)

    compositionStore.resetTerritoryParameter(MET, 'rotate')
    expect(parameterStore.getTerritoryParameters(MET).rotate).toEqual(reference.rotate)
    expect(parameterStore.getTerritoryParameters(MET).center).toEqual(reference.center)
    expect(compositionStore.differsFromReference).toBe(false)

    parameterStore.setTerritoryParameters(MET, rolled)
    compositionStore.resetTerritoryParameter(MET, 'center')
    expect(parameterStore.getTerritoryParameters(MET).rotate).toEqual(reference.rotate)
    expect(parameterStore.getTerritoryParameters(MET).center).toEqual(reference.center)
    expect(compositionStore.differsFromReference).toBe(false)
  })

  it('removes keys absent from the reference such as parallels or pixelClipExtent and adapts positioning after projection switches', async () => {
    await openAtlasWithCartographer(FRANCE)
    const compositionStore = useCompositionStore()
    const parameterStore = useParameterStore()

    parameterStore.changeTerritoryProjection(GP, createProjectionId('conic-conformal'))
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'rotate')).toBe(false)
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'center')).toBe(false)
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'parallels')).toBe(false)

    const placedRotate = parameterStore.getTerritoryParameters(GP).rotate
    parameterStore.setTerritoryParameters(GP, { rotate: [70, 0, 0], center: parameterStore.getTerritoryParameters(GP).center })
    parameterStore.setTerritoryParameter(GP, 'parallels', [14, 18])
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'rotate')).toBe(true)
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'parallels')).toBe(true)

    compositionStore.resetTerritoryParameter(GP, 'rotate')
    compositionStore.resetTerritoryParameter(GP, 'parallels')
    expect(parameterStore.getTerritoryParameters(GP).rotate).toEqual(placedRotate)
    expect(parameterStore.getTerritoryParameters(GP).parallels).toBeUndefined()
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'rotate')).toBe(false)
    expect(compositionStore.territoryParameterDiffersFromReference(GP, 'parallels')).toBe(false)
  })

  it('records per-parameter reset cleanly in undo and redo history', async () => {
    await openAtlasWithCartographer(FRANCE)
    useAppStore().state = 'ready'
    const compositionStore = useCompositionStore()
    const parameterStore = useParameterStore()
    const historyStore = useHistoryStore()
    const originalScale = parameterStore.getTerritoryParameters(MET).scaleMultiplier

    parameterStore.setTerritoryParameter(MET, 'scaleMultiplier', 2)
    historyStore.start()

    compositionStore.resetTerritoryParameter(MET, 'scaleMultiplier')
    expect(parameterStore.getTerritoryParameters(MET).scaleMultiplier).toBe(originalScale)

    compositionStore.undo()
    expect(parameterStore.getTerritoryParameters(MET).scaleMultiplier).toBe(2)

    compositionStore.redo()
    expect(parameterStore.getTerritoryParameters(MET).scaleMultiplier).toBe(originalScale)
  })
})
