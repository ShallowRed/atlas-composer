import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeScale, openAtlasWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { parseSharedLink, unpackComposition } from '@/core/view'
import { JsonFileLoader } from '@/services/data/json-file-loader'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useParameterStore } from '@/stores/parameters'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { useUrlState } from '../useUrlState'

const route = vi.hoisted(() => ({ name: 'map', query: {} as Record<string, string>, hash: '' }))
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

    it.each([5, 40])('restores the state in one initialization, with files that answer in %i ms', async (milliseconds) => {
      await startApplication(FRANCE)
      await useCompositionStore().initializeAtlas()
      const expected = snapshot().map(([code, ...settings]) => code === GUADELOUPE ? [code, 1, { x: 0, y: 0 }] : [code, ...settings])

      // Equal to the territory defaults, and different from the values of the composite preset
      route.query = { atlas: FRANCE, preset: 'france-inhabited-adjusted', t: '{"s_FR-GP":1,"tx_FR-GP":0,"ty_FR-GP":0}' }
      await startApplication(FRANCE)
      delayFiles(milliseconds)
      const loadAtlas = vi.spyOn(useAtlasStore(), 'loadAtlas')
      await useCompositionStore().startMapView(useUrlState().readSharedLink())

      expect(loadAtlas).toHaveBeenCalledTimes(1)
      expect(snapshot()).toEqual(expected)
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

  describe('the copy of a link', () => {
    const JAPAN = 'japan' as AtlasId
    const refused = () => Promise.reject(new DOMException('refused', 'NotAllowedError'))

    // A browser whose clipboard takes the content of an item once its promise ends
    function stubClipboard({ withItem }: { withItem: boolean }) {
      const texts: string[] = []
      const writeText = vi.fn(async (text: string) => void texts.push(text))
      const write = vi.fn(async ([item]: { content: Record<string, Promise<Blob>> }[]) => {
        const blob = await item!.content['text/plain']!
        expect(blob).toBeInstanceOf(Blob)
        expect(blob.type).toBe('text/plain')
        texts.push(await blob.text())
      })
      vi.stubGlobal('navigator', { clipboard: { writeText, write } })
      vi.stubGlobal('ClipboardItem', withItem
        ? class {
          content: Record<string, Promise<Blob>>
          constructor(content: Record<string, Promise<Blob>>) {
            this.content = content
          }
        }
        : undefined)
      return { texts, write, writeText }
    }

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it.each([[true, 'write'], [false, 'writeText']] as const)('gives the address that reopens the composition (ClipboardItem: %s)', async (withItem, method) => {
      const geoDataStore = await openAtlasWithCartographer(JAPAN)
      changeScale(1.75)
      const exported = geoDataStore.exportConfiguration()
      const clipboard = stubClipboard({ withItem })

      const copy = useUrlState().copyShareableUrl()
      // Safari refuses a writing that starts after the click
      expect(clipboard.write).toHaveBeenCalledTimes(withItem ? 1 : 0)
      expect(await copy).toBe(true)

      expect(clipboard[method]).toHaveBeenCalledOnce()
      const { origin, pathname, search, hash } = new URL(clipboard.texts[0]!)
      expect(`${origin}${pathname}${search}`).toBe(`${window.location.origin}${window.location.pathname}?atlas=japan`)
      const { packedComposition } = parseSharedLink({ atlas: JAPAN }, hash)
      const { metadata: { exportDate: _date, ...metadata }, ...file } = await unpackComposition(packedComposition!, 1e6) as CompositeProjectionConfig
      expect({ ...file, metadata }).toEqual(JSON.parse(JSON.stringify(exported.ok && { ...exported.value, metadata })))
    })

    it('counts a copied link, and none when the browser refuses the clipboard', async () => {
      await openAtlasWithCartographer('france' as AtlasId)
      const countAction = vi.spyOn(useTelemetryStore(), 'countAction')
      const { write } = stubClipboard({ withItem: true })

      expect(await useUrlState().copyShareableUrl()).toBe(true)
      write.mockImplementationOnce(refused)
      expect(await useUrlState().copyShareableUrl()).toBe(false)

      expect(countAction.mock.calls).toEqual([[{ name: 'link-copied' }, { atlasId: 'france', presetId: 'france-inhabited-adjusted' }]])
    })

    it('copies nothing without a checked territory, and says why', async () => {
      await openAtlasWithCartographer(JAPAN)
      for (const code of [...useViewStore().activeTerritoryCodes]) {
        useCompositionStore().removeTerritoryFromComposite(code)
      }
      const { texts } = stubClipboard({ withItem: true })

      expect(await useUrlState().copyShareableUrl()).toBe(false)

      expect(texts).toEqual([])
      expect(useUIStore().toasts).toEqual([expect.objectContaining({ error: { code: 'EXPORT_NO_TERRITORY' } })])
    })

    it('copies nothing that the editor would refuse to reopen', async () => {
      await openAtlasWithCartographer(JAPAN)
      changeScale(Number.NaN)
      const { texts } = stubClipboard({ withItem: true })

      expect(await useUrlState().copyShareableUrl()).toBe(false)

      expect(texts).toEqual([])
    })
  })
})
