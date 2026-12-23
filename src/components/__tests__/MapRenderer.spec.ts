import type { Ref, ShallowRef } from 'vue'
import type { useMapRender } from '@/composables/useMapRender'
import type { AtlasId } from '@/types'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { loadAtlasFromConfigs, withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import MapRenderer from '../MapRenderer.vue'

const editor = vi.hoisted(() => ({
  renderSelection: vi.fn(),
  moveLabel: null as Ref<string | null> | null,
}))

const render = vi.hoisted(() => ({
  map: null as unknown,
  renderSvg: vi.fn(async () => null),
  applyBasemap: vi.fn(),
}))

// The test sets the state of the basemap and counts the renders
vi.mock('@/composables/useMapRender', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/composables/useMapRender')>()
  return {
    useMapRender: () => render.map = { ...original.useMapRender(), renderSvg: render.renderSvg, applyBasemap: render.applyBasemap },
  }
})

// The test reads the label that the map passes to the editor and the redraws of the selection
vi.mock('@/composables/useClipExtentEditor', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/composables/useClipExtentEditor')>()
  return {
    useClipExtentEditor: (options: Parameters<typeof original.useClipExtentEditor>[0]) => {
      editor.moveLabel = options.moveLabel
      return { ...original.useClipExtentEditor(options), renderSelection: editor.renderSelection }
    },
  }
})

describe('mapRenderer', () => {
  beforeAll(async () => {
    await loadAtlasFromConfigs('france' as AtlasId)
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    withSetup(useSelectedTerritory).clearSelection()
  })

  // loadAtlasFromConfigs reads the configurations through a stubbed fetch
  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('redraws the selection when a move of the territory ends', async () => {
    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    wrapper.find('.map-plot').element.append(svg)
    editor.moveLabel!.value = 'X 10  Y 20'
    await nextTick()
    editor.renderSelection.mockClear()

    editor.moveLabel!.value = null
    await nextTick()

    expect(editor.renderSelection).toHaveBeenCalledWith(svg)
    wrapper.unmount()
  })

  it('reports the exception of a render', async () => {
    const unexpected = new Error('Unknown projection')
    const reportError = vi.spyOn(useTelemetryStore(), 'reportError')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    useGeoDataStore().cartographer = {} as never
    render.renderSvg.mockRejectedValueOnce(unexpected)

    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })

    await vi.waitFor(() => expect(reportError.mock.calls).toEqual([[unexpected]]))
    wrapper.unmount()
  })

  describe('outlines of the territories', () => {
    const LOADED = ok({ image: new Blob(), missingTiles: 0 })
    const PARTIAL = ok({ image: new Blob(), missingTiles: 3 })
    const FAILED = err({ code: 'BASEMAP_TILES_FAILED', missingTiles: 3 } as const)

    it.each([
      ['off, over a loaded basemap', { showOutlines: false, basemap: 'relief', loading: false, result: LOADED }, true],
      ['off, over a basemap with missing tiles', { showOutlines: false, basemap: 'relief', loading: false, result: PARTIAL }, true],
      ['off, while a basemap loads', { showOutlines: false, basemap: 'relief', loading: true, result: LOADED }, false],
      ['off, after an error', { showOutlines: false, basemap: 'relief', loading: false, result: FAILED }, false],
      ['off, before any basemap', { showOutlines: false, basemap: 'relief', loading: false, result: null }, false],
      ['off, without a basemap', { showOutlines: false, basemap: 'none', loading: false, result: LOADED }, false],
      ['on, over a loaded basemap', { showOutlines: true, basemap: 'relief', loading: false, result: LOADED }, false],
    ] as const)('%s', async (_name, { showOutlines, basemap, loading, result }, hidden) => {
      const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
      const map = render.map as ReturnType<typeof useMapRender>
      useUIStore().$patch({ showOutlines, basemap })
      ;(map.basemapLoading as ShallowRef<boolean>).value = loading
      map.basemapResult.value = result
      await nextTick()

      expect(wrapper.get('.map-plot').classes('map-plot--without-outlines')).toBe(hidden)
      wrapper.unmount()
    })

    it('hides them without another render of the map or of its basemap', async () => {
      vi.useFakeTimers()
      useGeoDataStore().cartographer = {} as never
      const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })
      wrapper.find('.map-plot').element.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
      await vi.runAllTimersAsync()
      const map = render.map as ReturnType<typeof useMapRender>
      map.basemapResult.value = LOADED
      render.renderSvg.mockClear()
      useUIStore().showGraticule = !useUIStore().showGraticule
      await vi.runAllTimersAsync()
      expect(render.renderSvg).toHaveBeenCalledOnce()
      render.renderSvg.mockClear()
      render.applyBasemap.mockClear()

      useUIStore().showOutlines = false
      await vi.runAllTimersAsync()

      expect(wrapper.get('.map-plot').classes('map-plot--without-outlines')).toBe(true)
      expect(render.renderSvg).not.toHaveBeenCalled()
      expect(render.applyBasemap).not.toHaveBeenCalled()
      wrapper.unmount()
      vi.useRealTimers()
    })
  })
})
