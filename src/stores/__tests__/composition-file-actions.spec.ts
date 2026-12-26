import type { GeoBounds } from '@atlas-composer/specification'
import type { AtlasId, ProjectionId, TerritoryCode } from '@/types/branded'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { enableAutoUnmount } from '@vue/test-utils'
import { getActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effect, isRef, nextTick, toRaw } from 'vue'
import { openAtlasWithCartographer, openFreeWorldWithCartographer, territoriesWithContours } from '@/__tests__/composite-utils'
import { loadAtlasFromConfigs, withSetup } from '@/__tests__/test-utils'
import { COMPOSITION_FILE_STORES, useSavedComposition } from '@/composables/useSavedComposition'
import { getAtlasConfig } from '@/core/atlases/registry'
import { EXAMPLES } from '@/core/examples'
import router from '@/router'
import { TerritoryDataLoader } from '@/services/data/territory-data-loader'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useBordersStore } from '@/stores/borders'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useDepartmentsStore } from '@/stores/departments'
import { useExamplesStore } from '@/stores/examples'
import { useGeoDataStore } from '@/stores/geoData'
import { useHistoryStore } from '@/stores/history'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { createPresetId } from '@/types/branded'

const JAPAN = 'japan' as AtlasId
const PORTUGAL = 'portugal' as AtlasId
const MAIN = 'JP-MAIN' as TerritoryCode
const HOKKAIDO = 'JP-01' as TerritoryCode
const RYUKYU = 'JP-RYU' as TerritoryCode
const DOKDO = 'JP-DOK' as TerritoryCode
const BOX: GeoBounds = [[-10, 35], [30, 60]]
// An inset of the main map of Japan, for which the canvas widens
const INSET: GeoBounds = [[139, 35], [141, 37]]
const OPTIONS = { arrangement: 'insets-right', scaleMode: 'readable' } as const

// The atlas japan on its preset, with the contours of its territories, or the free world with one traced zone, which starts a proposal
type Opening = 'japan' | 'free-world'

interface Call {
  opening?: Opening
  // The state from which the call starts, read as the file before the call
  arrange?: () => unknown
  run: () => unknown
}

// subscribed: its state enters the file and changes outside an execution of initializeAtlas;
// opening: its state enters the file and changes during an execution of initializeAtlas or with a subscribed store;
// outside: its state does not enter the file
type StoreClass = 'subscribed' | 'opening' | 'outside'

interface StoreEntry {
  class: StoreClass
  modifies: Record<string, Call>
  unchanged: Record<string, Call>
}

const zone = () => useCompositionEntriesStore().zoneCodes[0]!
const changeMainScale = () => useParameterStore().setTerritoryParameter(MAIN, 'scaleMultiplier', 3)
const call = (run: () => unknown, options: Omit<Call, 'run'> = {}): Call => ({ ...options, run })

const TABLE: Record<string, StoreEntry> = {
  useAppStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      startLoadingAtlas: call(() => useAppStore().startLoadingAtlas()),
      startLoadingGeoData: call(() => useAppStore().startLoadingGeoData()),
      startLoadingPreset: call(() => useAppStore().startLoadingPreset()),
      setReady: call(() => useAppStore().setReady()),
      setFailed: call(() => useAppStore().setFailed()),
    },
  },
  useAtlasStore: {
    class: 'opening',
    modifies: {
      // The file takes metadata.atlasId and atlasName from the loaded configuration of the selected atlas
      loadAtlas: call(() => useAtlasStore().loadAtlas(PORTUGAL), {
        arrange: async () => {
          await loadAtlasFromConfigs(PORTUGAL)
          useAtlasStore().selectedAtlasId = PORTUGAL
        },
      }),
    },
    unchanged: {
      territory: call(() => useAtlasStore().territory(MAIN)),
      territoryCenter: call(() => useAtlasStore().territoryCenter(MAIN)),
      latitudeBand: call(() => useAtlasStore().latitudeBand(MAIN)),
      displayedLatitudeBand: call(() => useAtlasStore().displayedLatitudeBand([MAIN, RYUKYU])),
    },
  },
  useBordersStore: {
    class: 'subscribed',
    modifies: {
      setRule: call(() => useBordersStore().setRule('un-maps'), { opening: 'free-world' }),
    },
    unchanged: {},
  },
  useCompositionEntriesStore: {
    class: 'subscribed',
    modifies: {
      setEntries: call(() => useCompositionEntriesStore().setEntries(useCompositionEntriesStore().entries.filter(({ code }) => code !== RYUKYU))),
      addEntry: call(() => useCompositionEntriesStore().addEntry({ ...useAtlasStore().territory(RYUKYU) }, useAtlasStore().territoryCodes), {
        arrange: () => useCompositionEntriesStore().entries = useCompositionEntriesStore().entries.filter(({ code }) => code !== RYUKYU),
      }),
      removeEntry: call(() => useCompositionEntriesStore().removeEntry(RYUKYU)),
      renameEntry: call(() => useCompositionEntriesStore().renameEntry(zone(), 'Renamed'), { opening: 'free-world' }),
      clear: call(() => useCompositionEntriesStore().clear()),
    },
    unchanged: {
      hasEntry: call(() => useCompositionEntriesStore().hasEntry(MAIN)),
    },
  },
  useCompositionStore: {
    class: 'outside',
    modifies: {
      startMapView: call(() => useCompositionStore().startMapView({ atlas: PORTUGAL, territories: new Map() })),
      initializeAtlas: call(() => useCompositionStore().initializeAtlas(), { arrange: changeMainScale }),
      loadPreset: call(() => useCompositionStore().loadPreset({ presetId: createPresetId('japan-adjusted') }), { arrange: changeMainScale }),
      importConfiguration: call(() => {
        const exported = useGeoDataStore().exportConfiguration()
        if (!exported.ok) {
          throw new Error(exported.error.code)
        }
        return useCompositionStore().importConfiguration({ ...exported.value, referenceScale: exported.value.referenceScale * 2 })
      }),
      resetTransforms: call(() => useCompositionStore().resetTransforms(), { arrange: changeMainScale }),
      resetTerritoryParameter: call(() => useCompositionStore().resetTerritoryParameter(MAIN, 'scaleMultiplier'), { arrange: changeMainScale }),
      resetTerritoryToDefaults: call(() => useCompositionStore().resetTerritoryToDefaults(MAIN), { arrange: changeMainScale }),
      addTerritoryToComposite: call(() => useCompositionStore().addTerritoryToComposite(DOKDO)),
      removeTerritoryFromComposite: call(() => useCompositionStore().removeTerritoryFromComposite(RYUKYU)),
      addZone: call(() => useCompositionStore().addZone(INSET)),
      removeZone: call(() => useCompositionStore().removeZone(zone()), { opening: 'free-world' }),
      renameZone: call(() => useCompositionStore().renameZone(zone(), 'Renamed'), { opening: 'free-world' }),
      setBorderRule: call(() => useCompositionStore().setBorderRule('un-maps'), { opening: 'free-world' }),
      startProposal: call(() => useCompositionStore().startProposal([MAIN, RYUKYU], OPTIONS)),
      recomposeProposal: call(() => useCompositionStore().recomposeProposal({ arrangement: 'insets-bottom' }), {
        arrange: () => useCompositionStore().startProposal([MAIN, HOKKAIDO, RYUKYU], OPTIONS),
      }),
      resetCanvas: call(() => useCompositionStore().resetCanvas(), { arrange: () => useProjectionStore().referenceScale = 1000 }),
      undo: call(() => useCompositionStore().undo(), { arrange: changeMainScale }),
      redo: call(() => useCompositionStore().redo(), {
        arrange: () => {
          changeMainScale()
          useCompositionStore().undo()
        },
      }),
      selectAtlas: call(() => useCompositionStore().selectAtlas(PORTUGAL)),
      openFreeWorld: call(() => useCompositionStore().openFreeWorld()),
    },
    unchanged: {
      territoryParameterDiffersFromReference: call(() => useCompositionStore().territoryParameterDiffersFromReference(MAIN, 'scaleMultiplier')),
      readConfigurationFile: call(() => {
        const exported = useGeoDataStore().exportConfiguration()
        return useCompositionStore().readConfigurationFile(new File([JSON.stringify(exported.ok ? exported.value : null)], 'composition.json'))
      }),
    },
  },
  useDepartmentsStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      setShown: call(() => useDepartmentsStore().setShown(true)),
    },
  },
  useExamplesStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      loadExplanations: call(() => useExamplesStore().loadExplanations(JAPAN)),
      loadPresetPreview: call(() => useExamplesStore().loadPresetPreview(createPresetId('japan-adjusted'))),
      loadExampleMap: call(() => useExamplesStore().loadExampleMap(EXAMPLES[0]!)),
      loadCompositionDemo: call(() => useExamplesStore().loadCompositionDemo(createPresetId('japan-adjusted'))),
      loadEarthquakes: call(() => useExamplesStore().loadEarthquakes()),
    },
  },
  useGeoDataStore: {
    class: 'opening',
    modifies: {
      // The cartographer is replaced: the file is unavailable until the new one is ready
      reinitialize: call(() => useGeoDataStore().reinitialize(getAtlasConfig(JAPAN)), { arrange: () => vi.mocked(useGeoDataStore().reinitialize).mockRestore() }),
    },
    unchanged: {
      setReinitializing: call(() => useGeoDataStore().setReinitializing(true)),
      loadAllAtlasData: call(() => useGeoDataStore().loadAllAtlasData(), {
        arrange: () => {
          vi.mocked(useGeoDataStore().loadAllAtlasData).mockRestore()
          vi.spyOn(TerritoryDataLoader.prototype, 'loadTerritories').mockResolvedValue({ territories: territoriesWithContours(JAPAN) })
        },
      }),
      clearAllData: call(() => useGeoDataStore().clearAllData()),
      clearError: call(() => useGeoDataStore().clearError()),
      failInitialization: call(() => useGeoDataStore().failInitialization({ code: 'INITIALIZATION_FAILED', reason: 'test' })),
      exportConfiguration: call(() => useGeoDataStore().exportConfiguration()),
      exportGeoJson: call(() => useGeoDataStore().exportGeoJson()),
      loadNeighbors: call(() => useGeoDataStore().loadNeighbors()),
      worldCountries: call(() => useGeoDataStore().worldCountries()),
      triggerRender: call(() => useGeoDataStore().triggerRender()),
    },
  },
  // It holds the states and gives the one to apply, which undo and redo of the composition store apply
  useHistoryStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      currentState: call(() => useHistoryStore().currentState()),
      start: call(() => useHistoryStore().start()),
      stop: call(() => useHistoryStore().stop()),
      record: call(() => useHistoryStore().record(), { arrange: changeMainScale }),
      back: call(() => useHistoryStore().back(), { arrange: changeMainScale }),
      forward: call(() => useHistoryStore().forward()),
    },
  },
  useParameterStore: {
    class: 'subscribed',
    modifies: {
      setTerritoryParameter: call(() => useParameterStore().setTerritoryParameter(MAIN, 'scaleMultiplier', 2)),
      setTerritoryParameters: call(() => useParameterStore().setTerritoryParameters(MAIN, { scaleMultiplier: 2, translateOffset: [10, 10] })),
      setTerritoryProjection: call(() => useParameterStore().setTerritoryProjection(MAIN, 'conic-conformal' as ProjectionId)),
      changeTerritoryProjection: call(() => useParameterStore().changeTerritoryProjection(MAIN, 'azimuthal-equal-area' as ProjectionId)),
      setTerritoryTranslation: call(() => useParameterStore().setTerritoryTranslation(MAIN, 'x', 25)),
      clearAllTerritoryOverrides: call(() => useParameterStore().clearAllTerritoryOverrides(RYUKYU)),
      clearAll: call(() => useParameterStore().clearAll()),
    },
    unchanged: {
      getTerritoryParameters: call(() => useParameterStore().getTerritoryParameters(MAIN)),
      getTerritoryProjection: call(() => useParameterStore().getTerritoryProjection(MAIN)),
      getTerritoryTranslation: call(() => useParameterStore().getTerritoryTranslation(MAIN)),
      getEffectiveParameters: call(() => useParameterStore().getEffectiveParameters(MAIN)),
      getAllParameters: call(() => useParameterStore().getAllParameters()),
      validateTerritoryParameters: call(() => useParameterStore().validateTerritoryParameters(MAIN, 'CONIC')),
      getParameterConstraints: call(() => useParameterStore().getParameterConstraints('CONIC')),
      getAxisControls: call(() => useParameterStore().getAxisControls('CONIC', 'rotate')),
      getExportableParameters: call(() => useParameterStore().getExportableParameters(MAIN)),
    },
  },
  usePresetDefaultsStore: {
    class: 'subscribed',
    modifies: {
      // The file holds the reference in editor.reference, the proposal in editor.proposal and the preset in editor.presetId
      storePresetId: call(() => usePresetDefaultsStore().storePresetId(null)),
      storePresetDefaults: call(() => usePresetDefaultsStore().storePresetDefaults({})),
      storeProposal: call(() => usePresetDefaultsStore().storeProposal({ codes: [MAIN], additions: [], ...OPTIONS, reasons: {} })),
      addToReference: call(() => usePresetDefaultsStore().addToReference(RYUKYU, { ...usePresetDefaultsStore().presetParameters[RYUKYU], scaleMultiplier: 2 })),
      removeFromReference: call(() => usePresetDefaultsStore().removeFromReference(RYUKYU)),
      addToProposal: call(() => usePresetDefaultsStore().addToProposal(DOKDO, { scaleMultiplier: 2 }, 'midLatitude'), {
        arrange: () => useCompositionStore().startProposal([MAIN, RYUKYU], OPTIONS),
      }),
      storePresetCanvas: call(() => usePresetDefaultsStore().storePresetCanvas({ referenceScale: 1000, dimensions: { width: 100, height: 100 } })),
      clearAll: call(() => usePresetDefaultsStore().clearAll()),
    },
    unchanged: {
      referenceCanvas: call(() => usePresetDefaultsStore().referenceCanvas()),
      territoryDiffersFromPreset: call(() => usePresetDefaultsStore().territoryDiffersFromPreset(MAIN, {})),
      territoriesDifferFromPreset: call(() => usePresetDefaultsStore().territoriesDifferFromPreset({}, new Set([MAIN]))),
      canvasDiffersFromPreset: call(() => usePresetDefaultsStore().canvasDiffersFromPreset({ referenceScale: 1000, dimensions: { width: 100, height: 100 } })),
    },
  },
  useProjectionStore: {
    class: 'subscribed',
    modifies: {},
    unchanged: {},
  },
  useSavedCompositionStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      readAtOpening: call(() => useSavedCompositionStore().readAtOpening({ withLink: false })),
      markUnreadable: call(() => useSavedCompositionStore().markUnreadable()),
      beginOpening: call(() => useSavedCompositionStore().beginOpening()),
      endOpening: call(() => useSavedCompositionStore().endOpening({ writes: true })),
      markChanged: call(() => useSavedCompositionStore().markChanged()),
      save: call(() => useSavedCompositionStore().save()),
      dismissUnreadable: call(() => useSavedCompositionStore().dismissUnreadable()),
      answerReplacement: call(() => useSavedCompositionStore().answerReplacement('replace')),
    },
  },
  useTelemetryStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      countPageView: call(() => useTelemetryStore().countPageView(router.resolve('/about'))),
      countAction: call(() => useTelemetryStore().countAction({ name: 'link-copied' }, { atlasId: JAPAN, presetId: null })),
      countOpening: call(() => useTelemetryStore().countOpening('choice', { atlasId: JAPAN, presetId: null })),
      reportError: call(() => useTelemetryStore().reportError(new Error('Unexpected'))),
      setCounted: call(() => useTelemetryStore().setCounted(false)),
    },
  },
  useUIStore: {
    class: 'outside',
    modifies: {},
    unchanged: {
      setHoveredTerritory: call(() => useUIStore().setHoveredTerritory(MAIN)),
      clearHoveredTerritory: call(() => useUIStore().clearHoveredTerritory()),
      showToast: call(() => useUIStore().showToast('Message')),
      showErrorToast: call(() => useUIStore().showErrorToast({ code: 'EXPORT_NOT_AVAILABLE' }, 0)),
      dismissToast: call(() => useUIStore().dismissToast('toast-0')),
      startTracingInset: call(() => useUIStore().startTracingInset()),
      stopTracingInset: call(() => useUIStore().stopTracingInset()),
    },
  },
  useViewStore: {
    class: 'subscribed',
    modifies: {
      addTerritoryToComposite: call(() => useViewStore().addTerritoryToComposite(RYUKYU), {
        arrange: () => useViewStore().activeTerritoryCodes = new Set([MAIN, HOKKAIDO]),
      }),
      removeTerritoryFromComposite: call(() => useViewStore().removeTerritoryFromComposite(RYUKYU)),
      setActiveTerritories: call(() => useViewStore().setActiveTerritories([MAIN])),
    },
    unchanged: {},
  },
}

// Calls of an action of an opening store outside src/stores/composition.ts: the default atlas, loaded before the mount of the
// application, so before any opening of the editor
const ADMITTED_CALLS = [
  { file: 'src/main.ts', line: 'useAtlasStore(pinia).loadAtlas(DEFAULT_ATLAS).then((result) => {' },
]

const storeModules = import.meta.glob<Record<string, unknown>>('../*.ts', { eager: true })
const storeFunctions = Object.values(storeModules).flatMap(module => Object.entries(module)
  .filter(([name, value]) => /^use\w+Store$/.test(name) && typeof value === 'function')) as [string, () => Record<string, unknown>][]

function actionsOf(store: Record<string, unknown>): string[] {
  return Object.keys(store).filter(key => !key.startsWith('$') && !key.startsWith('_') && typeof store[key] === 'function').sort()
}

// The application becomes ready after the shortest display of its skeleton, which the tests do not wait for
function endSkeleton() {
  useAppStore().state = 'ready'
}

async function open(opening: Opening = 'japan') {
  if (opening === 'japan') {
    await openAtlasWithCartographer(JAPAN)
    useGeoDataStore().territoriesData = territoriesWithContours(JAPAN)
  }
  else {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone(BOX)
  }
  endSkeleton()
}

// The exported file without its date, or the error of the export; an atlas selected before the load of its configuration makes the export throw
function exportedFile(): string {
  let exported: ReturnType<ReturnType<typeof useGeoDataStore>['exportConfiguration']>
  try {
    exported = useGeoDataStore().exportConfiguration()
  }
  catch (error) {
    return String(error)
  }
  if (!exported.ok) {
    return JSON.stringify(exported.error)
  }
  const { metadata: { exportDate: _date, ...metadata }, ...file } = exported.value
  return JSON.stringify({ ...file, metadata })
}

// The file before the call, right after its synchronous part, and after its end
async function filesAround({ opening, arrange, run }: Call): Promise<{ before: string, during: string, after: string }> {
  await open(opening)
  await arrange?.()
  const before = exportedFile()
  const pending = run()
  const during = exportedFile()
  await pending
  return { before, during, after: exportedFile() }
}

const SOURCES = execFileSync('git', ['ls-files', 'src'], { encoding: 'utf8' }).trim().split('\n').filter(file => /\.(?:ts|vue)$/.test(file) && !file.includes('__tests__')).map(file => ({ file, lines: readFileSync(file, 'utf8').split('\n') }))

// The pattern is a function when it depends on the file, for example the names of the variables that hold a store
function linesMatching(pattern: RegExp | ((lines: string[]) => RegExp), allowedFiles: string[]): string[] {
  return SOURCES.filter(({ file }) => !allowedFiles.includes(file)).flatMap(({ file, lines }) => {
    const filePattern = typeof pattern === 'function' ? pattern(lines) : pattern
    return lines
      .flatMap((line, index) => filePattern.test(line) ? [{ file, line: line.trim(), location: `${file}:${index + 1}` }] : [])
      .filter(found => !ADMITTED_CALLS.some(admitted => admitted.file === found.file && admitted.line === found.line))
      .map(({ location, line }) => `${location}: ${line}`)
  })
}

// The stores whose reactive state the export reads, by the dependencies that Vue tracks during the call: the refs and
// computed of each store, and its state in Pinia; a read of a function or of a raw object of a store is left out. A state that the export reads
// only through a computed of another store counts for that other store, and a branch of the export that the opened
// states skip goes unseen
function storesReadByExport(): string[] {
  const owners = new Map<object, string>()
  for (const [name, useStore] of storeFunctions) {
    const store = useStore() as { $id: string }
    owners.set(toRaw(getActivePinia()!.state.value[store.$id]), name)
    for (const value of Object.values(toRaw(store))) {
      if (isRef(value)) {
        owners.set(value, name)
      }
    }
  }
  const read = new Set<string>()
  const runner = effect(() => useGeoDataStore().exportConfiguration(), {
    onTrack: ({ target }) => {
      const owner = owners.get(target)
      if (owner) {
        read.add(owner)
      }
    },
  })
  runner.effect.stop()
  return [...read].sort()
}

function storeFile(name: string): string {
  const path = Object.entries(storeModules).find(([, module]) => name in module)![0]
  return `src/stores/${path.replace('../', '')}`
}

describe('the stores and the actions that change the composition file', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })
  // A writing left waiting makes the stores of its test the active ones during another test
  enableAutoUnmount(afterEach)

  it('classify each store of src/stores/', () => {
    expect(storeFunctions.map(([name]) => name).sort()).toEqual(Object.keys(TABLE).sort())
  })

  it.each(storeFunctions)('classify each action of %s', async (name, useStore) => {
    await open()
    const { modifies, unchanged } = TABLE[name]!

    expect(actionsOf(useStore())).toEqual([...Object.keys(modifies), ...Object.keys(unchanged)].sort())
  })

  const modifyingCalls = Object.entries(TABLE).flatMap(([name, { modifies }]) => Object.entries(modifies).map(([action, entry]) => [`${name}().${action}`, entry] as const))
  const unchangingCalls = Object.entries(TABLE).flatMap(([name, { unchanged }]) => Object.entries(unchanged).map(([action, entry]) => [`${name}().${action}`, entry] as const))

  it.each(modifyingCalls)('%s changes the exported file', async (_action, entry) => {
    const { before, during, after } = await filesAround(entry)

    expect(during !== before || after !== before).toBe(true)
  })

  const subscribedStores = Object.entries(TABLE).filter(([, { class: storeClass }]) => storeClass === 'subscribed')

  it('are subscribed to by the saved composition, for each subscribed store', () => {
    const names = COMPOSITION_FILE_STORES.map(useStore => storeFunctions.find(([, candidate]) => candidate as unknown === useStore)![0])

    expect(names.sort()).toEqual(subscribedStores.map(([name]) => name).sort())
  })

  const subscribedCalls = subscribedStores.flatMap(([name, { modifies }]) => Object.entries(modifies).map(([action, entry]) => [`${name}().${action}`, entry] as const))

  it.each(subscribedCalls)('%s marks the saved composition as changed', async (_action, { opening, arrange, run }) => {
    await open(opening)
    await arrange?.()
    const markChanged = vi.spyOn(useSavedCompositionStore(), 'markChanged')
    withSetup(useSavedComposition)

    await run()
    await nextTick()

    expect(markChanged).toHaveBeenCalled()
  })

  // An opening replaces the atlas: it starts another history
  const OPENING_ACTIONS = ['startMapView', 'initializeAtlas', 'selectAtlas', 'openFreeWorld']
  const undoneCalls = Object.entries({ ...Object.fromEntries(subscribedStores), useCompositionStore: TABLE.useCompositionStore! })
    .flatMap(([name, { modifies }]) => Object.entries(modifies).map(([action, entry]) => [name, action, entry] as const))
    .filter(([, action]) => ![...OPENING_ACTIONS, 'undo', 'redo'].includes(action))

  it.each(undoneCalls)('%s().%s is undone and given back exactly', async (_name, _action, { opening, arrange, run }) => {
    await open(opening)
    await arrange?.()
    useHistoryStore().start()
    const before = exportedFile()
    await run()
    endSkeleton()
    const after = exportedFile()
    const { undo, redo } = useCompositionStore()

    undo()
    expect(exportedFile()).toEqual(before)
    expect(useCompositionStore().canUndo).toBe(false)
    redo()
    expect(exportedFile()).toEqual(after)
    expect(useCompositionStore().canRedo).toBe(false)
  })

  it.each(OPENING_ACTIONS)('useCompositionStore().%s starts another history', async (action) => {
    await open()
    changeMainScale()
    useHistoryStore().record()
    expect(useCompositionStore().canUndo).toBe(true)

    await TABLE.useCompositionStore!.modifies[action]!.run()
    endSkeleton()

    expect(useCompositionStore().canUndo).toBe(false)
  })

  it.each(unchangingCalls)('%s leaves the exported file unchanged', async (_action, entry) => {
    const { before, during, after } = await filesAround(entry)

    expect(during).toEqual(before)
    expect(after).toEqual(before)
  })

  it.each<Opening>(['japan', 'free-world'])('read during the export of %s the state of the subscribed and opening stores only', async (opening) => {
    await open(opening)
    expect(usePresetDefaultsStore().proposal !== null).toBe(opening === 'free-world')
    const exported = Object.entries(TABLE).filter(([, { class: storeClass }]) => storeClass !== 'outside').map(([name]) => name).sort()

    expect(storesReadByExport()).toEqual(exported)
  })

  const openingStores = Object.entries(TABLE).filter(([, { class: storeClass }]) => storeClass === 'opening')

  it.each(openingStores)('call the actions of %s that change the file from src/stores/composition.ts only', (name, { modifies }) => {
    const calls = Object.keys(modifies).flatMap(action => linesMatching(new RegExp(`\\b${action}\\s*\\(`), [storeFile(name), 'src/stores/composition.ts']))

    expect(calls).toEqual([])
  })

  it.each(openingStores)('assign a state property of %s, call its $patch, assign its $state and pass it to storeToRefs in its file and in src/stores/composition.ts only', async (name) => {
    await open()
    const [, useStore] = storeFunctions.find(([candidate]) => candidate === name)!
    const allowedFiles = [storeFile(name), 'src/stores/composition.ts']
    const writes = Object.keys((useStore() as { $state: object }).$state).flatMap(property => linesMatching(
      new RegExp(`\\.${property}\\s*(?:(?:\\?\\?|\\|\\||&&|[-+*/])?=(?!=)|\\+\\+|--)|v-model(?::\\w+)?="[^"]*\\.${property}"`),
      allowedFiles,
    ))
    const patchesAndRefs = linesMatching((lines) => {
      const variables = lines.flatMap(line => new RegExp(`(\\w+)\\s*=\\s*${name}\\([^)]*\\)\\s*$`).exec(line)?.slice(1) ?? [])
      const store = `(?:${[`${name}\\([^)]*\\)`, ...variables.map(variable => `\\b${variable}\\b`)].join('|')})`
      return new RegExp(`${store}\\s*\\.\\s*\\$(?:patch\\b|state\\s*=(?!=))|storeToRefs\\(\\s*${store}`)
    }, allowedFiles)

    expect([...writes, ...patchesAndRefs]).toEqual([])
  })
})
