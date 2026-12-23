import type { Ref } from 'vue'
import type { AtlasId } from '@/types'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { loadAtlasFromConfigs, withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import i18n from '@/i18n'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import MapRenderer from '../MapRenderer.vue'

const editor = vi.hoisted(() => ({
  renderSelection: vi.fn(),
  moveLabel: null as Ref<string | null> | null,
}))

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
    useGeoDataStore().cartographer = { render: async () => Promise.reject(unexpected) } as unknown as ReturnType<typeof useGeoDataStore>['cartographer']

    const wrapper = mount(MapRenderer, { global: { plugins: [i18n] } })

    await vi.waitFor(() => expect(reportError.mock.calls).toEqual([[unexpected]]))
    wrapper.unmount()
  })
})
