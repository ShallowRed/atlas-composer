import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openCompositeWithContours, openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { readCompositeSources } from '@/__tests__/test-utils'
import { parseSharedLink } from '@/core/view'
import { JsonFileLoader } from '@/services/data/json-file-loader'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUrlState } from '../useUrlState'

const route = vi.hoisted(() => ({ name: 'map', query: {} as Record<string, string> }))
const replace = vi.hoisted(() => vi.fn())

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({ replace }),
}))

describe('useUrlState', () => {
  beforeEach(() => {
    route.query = {}
    vi.restoreAllMocks()
  })

  it.each([['map', [[{ name: 'map' }]]], ['atlases', []]])('removes the link of the address on the route %s only when it is the editor', async (name, calls) => {
    await startApplication('france' as AtlasId)
    route.name = name
    route.query = { atlas: 'france' }
    replace.mockClear()

    await useUrlState().openFromAddress()

    expect(replace.mock.calls).toEqual(calls)
    route.name = 'map'
  })

  describe('shared link of the France atlas', () => {
    const FRANCE = 'france' as AtlasId
    const GUADELOUPE = 'FR-GP' as TerritoryCode

    function delayFiles(milliseconds: number) {
      const loadJSON = JsonFileLoader.loadJSON
      vi.spyOn(JsonFileLoader, 'loadJSON').mockImplementation(async (path: string) => {
        await new Promise(resolve => setTimeout(resolve, milliseconds))
        return loadJSON.call(JsonFileLoader, path)
      })
    }

    function snapshot() {
      const parameterStore = useParameterStore()
      return useGeoDataStore().filteredTerritories.map(({ code }) => [
        code,
        parameterStore.getTerritoryParameters(code).scaleMultiplier ?? 1,
        parameterStore.getTerritoryTranslation(code),
      ])
    }

    async function openFranceWithSettings() {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()

      // Equal to the territory defaults, and different from the values of the composite preset
      const parameterStore = useParameterStore()
      parameterStore.setTerritoryParameter(GUADELOUPE, 'scaleMultiplier', 1)
      parameterStore.setTerritoryTranslation(GUADELOUPE, 'x', 0)
      parameterStore.setTerritoryTranslation(GUADELOUPE, 'y', 0)
    }

    it.each([5, 40])('restores the state in one initialization, with files that answer in %i ms', async (milliseconds) => {
      await openFranceWithSettings()
      const expected = snapshot()
      route.query = useUrlState().serializeState()

      await startApplication(FRANCE)
      delayFiles(milliseconds)
      const loadAtlas = vi.spyOn(useAtlasStore(), 'loadAtlas')
      await useCompositionStore().startMapView(useUrlState().readSharedLink())

      expect(loadAtlas).toHaveBeenCalledTimes(1)
      expect(snapshot()).toEqual(expected)
    })

    it('reads each key that serializeState writes', async () => {
      await openFranceWithSettings()
      const state = useUrlState().serializeState()

      expect(Object.keys(state)).toEqual(['atlas', 'preset', 't'])
      expect(parseSharedLink({ atlas: state.atlas! }).atlas).toBe(FRANCE)
      for (const key of ['preset', 't']) {
        const { [key]: _, ...others } = state
        expect(parseSharedLink(others), key).not.toEqual(parseSharedLink(state))
      }
    })

    it('opens another atlas in one initialization', async () => {
      route.query = { atlas: 'usa', view: 'unified' }
      await startApplication(FRANCE)
      const loadAtlas = vi.spyOn(useAtlasStore(), 'loadAtlas')

      await useCompositionStore().startMapView(useUrlState().readSharedLink())

      expect(loadAtlas.mock.calls.map(([atlasId]) => atlasId)).toEqual(['usa'])
      expect(useAtlasStore().currentAtlasConfig?.id).toBe('usa')
    })

    it('opens the default layout of the atlas without a query', async () => {
      await startApplication(FRANCE)

      await useCompositionStore().startMapView(useUrlState().readSharedLink())

      expect(useCompositionEntriesStore().entries.map(({ code }) => code)).toContain('FR-MET')
    })

    async function openLink(query: Record<string, string>) {
      route.query = { atlas: FRANCE, ...query }
      await startApplication(FRANCE)
      await useCompositionStore().startMapView(useUrlState().readSharedLink())
    }

    it('ignores the scale and the translation out of bounds', async () => {
      await openLink({ t: '{"s_FR-GP":0,"tx_FR-GP":1e308,"ty_FR-GP":0}' })
      const parameterStore = useParameterStore()

      expect(parameterStore.getTerritoryParameters(GUADELOUPE).scaleMultiplier).not.toBe(0)
      expect(parameterStore.getTerritoryTranslation(GUADELOUPE).x).not.toBe(1e308)
    })

    it('ignores a territory that the atlas does not have', async () => {
      await openLink({ t: '{"s_NOWHERE":2}' })

      expect(useParameterStore().getTerritoryParameters('NOWHERE' as TerritoryCode).scaleMultiplier).toBeUndefined()
    })
  })

  it('writes the atlas, the preset, the settings of the territories and the proposal alone', async () => {
    route.query = {}
    await openCompositeWithContours('france' as AtlasId)
    const allowed = ['atlas', 'preset', 't', 'proposal', 'proposalVersion', 'added', 'arrangement', 'scaleMode', 'canvas']

    expect(Object.keys(useUrlState().serializeState()).filter(key => !allowed.includes(key))).toEqual([])
  })

  it('writes the preset of every layout and restores it on open, and omits it for an imported file or a proposal', async () => {
    route.query = {}
    await startApplication('france' as AtlasId)
    await useCompositionStore().initializeAtlas()
    expect(useUrlState().serializeState().preset).toBe('france-inhabited-adjusted')

    await useCompositionStore().loadPreset({ presetId: 'france-inhabited-equal' as PresetId })
    const serialized = useUrlState().serializeState()
    expect(serialized.preset).toBe('france-inhabited-equal')

    route.query = serialized
    await startApplication('france' as AtlasId)
    await useCompositionStore().startMapView(useUrlState().readSharedLink())
    expect(usePresetDefaultsStore().presetId).toBe('france-inhabited-equal')
    expect(useCompositionEntriesStore().entries.map(({ code }) => code)).toContain('FR-NC')

    await useCompositionStore().importConfiguration(readCompositeSources().find(({ presetId }) => presetId === 'france-departments-equal')!.config)
    expect(useUrlState().serializeState().preset).toBeUndefined()

    await openCompositeWithContours('japan' as AtlasId)
    useCompositionStore().startProposal(['JP-MAIN', 'JP-RYU'] as TerritoryCode[], { arrangement: 'insets-right', scaleMode: 'readable' })
    expect(useUrlState().serializeState().preset).toBeUndefined()
  })

  it('counts a copied link, and none when the browser refuses the clipboard', async () => {
    await startApplication('france' as AtlasId)
    await useCompositionStore().initializeAtlas()
    const countAction = vi.spyOn(useTelemetryStore(), 'countAction')
    const writeText = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    expect(await useUrlState().copyShareableUrl()).toBe(true)
    writeText.mockRejectedValueOnce(new DOMException('refused', 'NotAllowedError'))
    expect(await useUrlState().copyShareableUrl()).toBe(false)
    vi.unstubAllGlobals()

    expect(countAction.mock.calls).toEqual([[{ name: 'link-copied' }, { atlasId: 'france', presetId: 'france-inhabited-adjusted' }]])
  })

  describe('traced zones', () => {
    it('writes no zone and no proposal in the link of the free world', async () => {
      route.query = {}
      await openFreeWorldWithCartographer()
      useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
      const state = useUrlState().serializeState()

      expect(JSON.stringify(state)).not.toContain('ZZ-')
      expect(state).not.toHaveProperty('proposal')
      expect(state).not.toHaveProperty('arrangement')
      expect(state).not.toHaveProperty('scaleMode')
    })

    it('writes the scale and the position of a zone of the layout', async () => {
      route.query = {}
      await openCompositeWithContours('europe' as AtlasId)
      const zone = 'ZZ-1' as TerritoryCode
      useParameterStore().setTerritoryParameter(zone, 'scaleMultiplier', 1.5)
      const { t } = useUrlState().serializeState()

      expect(JSON.parse(t!)).toMatchObject({ 's_ZZ-1': 1.5, 'tx_ZZ-1': -60, 'ty_ZZ-1': 0 })
    })

    it('writes nothing of a zone of the layout once it is removed', async () => {
      route.query = {}
      await openCompositeWithContours('europe' as AtlasId)
      useCompositionStore().removeZone('ZZ-1' as TerritoryCode)

      expect(JSON.stringify(useUrlState().serializeState())).not.toContain('ZZ-1')
    })

    it('writes the territories of a proposal without its zones', async () => {
      route.query = {}
      await openCompositeWithContours('japan' as AtlasId)
      useCompositionStore().startProposal(['JP-MAIN', 'JP-RYU'] as TerritoryCode[], { arrangement: 'insets-right', scaleMode: 'readable' })
      useCompositionStore().addZone([[135, 33], [141, 37]])
      const state = useUrlState().serializeState()

      expect(JSON.stringify(state)).toContain('JP-RYU')
      expect(JSON.stringify(state)).not.toContain('ZZ-')
    })
  })
})
