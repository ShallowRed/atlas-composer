import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import type { AtlasId } from '@/types/branded'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openAtlasWithCartographer, openFreeWorldWithCartographer, openLinkOf } from '@/__tests__/composite-utils'
import { stubWorldTopology } from '@/__tests__/test-utils'
import { useAppStore } from '@/stores/app'
import { useBordersStore } from '@/stores/borders'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useHistoryStore } from '@/stores/history'
import { useUIStore } from '@/stores/ui'

const FRANCE = 'france' as AtlasId
const BOX: GeoBounds = [[10, 35], [30, 50]]
const OTHER_BOX: GeoBounds = [[60, 5], [90, 35]]

// The rule whose countries the map draws: the stubbed topology holds Kosovo by de facto control only
function drawnRule() {
  const codes = useGeoDataStore().cartographer!.neighbors.map(({ properties }) => properties?.code)
  return codes.length === 0 ? 'none' : codes.includes('WD-Kosovo') ? 'de-facto' : 'un-maps'
}

function exportedConfig(): CompositeProjectionConfig {
  const exported = useGeoDataStore().exportConfiguration()
  if (!exported.ok) {
    throw new Error(exported.error.code)
  }
  return exported.value
}

// The free world with a zone and the countries of the topology. The opening stubs fetch, and the read that it starts, without the topology, fails and is forgotten
async function openFreeWorld(answer?: Parameters<typeof stubWorldTopology>[0]) {
  await openFreeWorldWithCartographer()
  stubWorldTopology(answer)
  useCompositionStore().addZone(BOX)
  // The application becomes ready after the shortest display of its skeleton
  useAppStore().state = 'ready'
  await vi.waitFor(async () => {
    await useGeoDataStore().loadNeighbors()
    expect(drawnRule()).toBe('de-facto')
  })
  return useCompositionStore()
}

async function openUnMaps() {
  const compositionStore = await openFreeWorld()
  compositionStore.setBorderRule('un-maps')
  await flushPromises()
  return compositionStore
}

describe('the rule of the borders', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('gives its countries to the map', async () => {
    const compositionStore = await openFreeWorld()

    compositionStore.setBorderRule('un-maps')
    await flushPromises()
    expect(drawnRule()).toBe('un-maps')

    compositionStore.setBorderRule('de-facto')
    await flushPromises()
    expect(drawnRule()).toBe('de-facto')
  })

  it('is written in the file for the maps of the United Nations only', async () => {
    const compositionStore = await openFreeWorld()
    expect(exportedConfig().editor).not.toHaveProperty('borders')

    compositionStore.setBorderRule('un-maps')
    expect(exportedConfig().editor!.borders).toBe('un-maps')
  })

  it.each([
    ['addZone', () => useCompositionStore().addZone(OTHER_BOX)],
    ['renameZone', () => useCompositionStore().renameZone(useCompositionEntriesStore().zoneCodes[0]!, 'Renamed')],
    ['removeZone', () => useCompositionStore().removeZone(useCompositionEntriesStore().zoneCodes[0]!)],
    ['startProposal', () => useCompositionStore().startProposal([useCompositionEntriesStore().zoneCodes[0]!], { arrangement: 'insets-right', scaleMode: 'readable' })],
    ['recomposeProposal', () => useCompositionStore().recomposeProposal({ arrangement: 'insets-bottom' })],
    ['resetTransforms', () => useCompositionStore().resetTransforms()],
  ])('stays after %s', async (_action, run) => {
    await openUnMaps()

    await run()
    await flushPromises()

    expect(useBordersStore().rule).toBe('un-maps')
    expect(drawnRule()).toBe('un-maps')
  })

  it('comes back with undo and redo, with its countries', async () => {
    const compositionStore = await openFreeWorld()
    useHistoryStore().start()
    compositionStore.setBorderRule('un-maps')
    await flushPromises()

    compositionStore.undo()
    await flushPromises()
    expect(useBordersStore().rule).toBe('de-facto')
    expect(drawnRule()).toBe('de-facto')

    compositionStore.redo()
    await flushPromises()
    expect(useBordersStore().rule).toBe('un-maps')
    expect(drawnRule()).toBe('un-maps')
  })

  it('comes from an imported file, with its countries, and a file without it gives de facto control', async () => {
    const compositionStore = await openUnMaps()
    const unMaps = exportedConfig()
    const { borders: _borders, ...editor } = unMaps.editor!

    await compositionStore.importConfiguration({ ...unMaps, editor })
    await flushPromises()
    expect(useBordersStore().rule).toBe('de-facto')
    expect(drawnRule()).toBe('de-facto')

    await compositionStore.importConfiguration(unMaps)
    await flushPromises()
    expect(useBordersStore().rule).toBe('un-maps')
    expect(drawnRule()).toBe('un-maps')
  })

  it('comes from a link, and leaves with the opening of another atlas', async () => {
    await openUnMaps()

    expect(await openLinkOf(exportedConfig())).toBe(true)
    expect(useBordersStore().rule).toBe('un-maps')

    await useCompositionStore().selectAtlas(FRANCE)
    expect(useBordersStore().rule).toBe('de-facto')
    expect(exportedConfig().editor).not.toHaveProperty('borders')
  })

  it('refuses a change during the initialization of an atlas', async () => {
    const compositionStore = await openFreeWorld()
    const initialization = compositionStore.initializeAtlas()

    expect(compositionStore.isInitializing).toBe(true)
    expect(() => compositionStore.setBorderRule('un-maps')).toThrow()
    await initialization
    expect(useBordersStore().rule).toBe('de-facto')
  })

  it('stays de facto control in an atlas, whatever its file holds', async () => {
    await openAtlasWithCartographer(FRANCE)
    const compositionStore = useCompositionStore()
    const config = exportedConfig()

    await compositionStore.importConfiguration({ ...config, editor: { ...config.editor, borders: 'un-maps' } })

    expect(useBordersStore().rule).toBe('de-facto')
    expect(exportedConfig().editor).not.toHaveProperty('borders')
    expect(() => compositionStore.setBorderRule('un-maps')).toThrow('free world')
  })

  it('gives its countries to the GeoJSON export', async () => {
    const compositionStore = await openFreeWorld()
    const exportedCodes = async () => {
      const exported = await useGeoDataStore().exportGeoJson()
      return exported.ok && JSON.parse(exported.value.content).features.map(({ properties }: GeoJSON.Feature) => properties?.code)
    }

    expect(await exportedCodes()).toContain('WD-Kosovo')
    compositionStore.setBorderRule('un-maps')
    const codes = await exportedCodes()
    expect(codes).toContain('WD-688')
    expect(codes).not.toContain('WD-Kosovo')
  })

  it('says that its countries are missing in a topology without them, and keeps those of de facto control', async () => {
    const compositionStore = await openFreeWorld((world) => {
      const { objects: { territories }, ...topology } = JSON.parse(world)
      return new Response(JSON.stringify({ ...topology, objects: { territories } }))
    })

    compositionStore.setBorderRule('un-maps')
    await vi.waitFor(() => expect(useUIStore().toasts).toMatchObject([{ type: 'error', error: { code: 'GEODATA_MISSING_OBJECT', objectName: 'unMaps' } }]))

    expect(drawnRule()).toBe('de-facto')
  })
})
