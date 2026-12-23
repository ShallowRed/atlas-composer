import type { GeoJsonExport } from '@/types/geojson-export'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import GeoJsonExportButton from '../GeoJsonExportButton.vue'

const EXPORT: GeoJsonExport = { content: '{}', fileName: 'france-projection.geojson', coordinateSpace: 'main-frame' }

function mountButton() {
  const wrapper = mount(GeoJsonExportButton, { global: { plugins: [i18n] } })
  return { wrapper, button: wrapper.find('button') }
}

describe('geoJsonExportButton', () => {
  let downloads: string[]

  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
    downloads = []
    URL.createObjectURL = vi.fn(() => 'blob:export')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('downloads the file once, then counts the action', async () => {
    let finish!: () => void
    const exportGeoJson = vi.spyOn(useGeoDataStore(), 'exportGeoJson').mockImplementation(() => new Promise((resolve) => {
      finish = () => resolve(ok(EXPORT))
    }))
    const countAction = vi.spyOn(useTelemetryStore(), 'countAction')
    const { wrapper, button } = mountButton()

    await button.trigger('click')
    await button.trigger('click')
    expect(exportGeoJson).toHaveBeenCalledTimes(1)
    expect(button.attributes()).toMatchObject({ 'aria-busy': 'true', 'disabled': '' })
    expect(countAction).not.toHaveBeenCalled()

    finish()
    await flushPromises()
    expect(downloads).toEqual(['france-projection.geojson'])
    expect(countAction.mock.calls.map(([action]) => action)).toEqual([{ name: 'map-exported', format: 'geojson', method: 'download' }])
    expect(button.attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).toBe('Download GeoJSON')
  })

  it('tells when the file has the coordinates of the page, until the next export', async () => {
    const exportGeoJson = vi.spyOn(useGeoDataStore(), 'exportGeoJson').mockResolvedValueOnce(ok({ ...EXPORT, coordinateSpace: 'canvas' }))
    const { wrapper, button } = mountButton()

    await button.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('has the coordinates of the page')

    exportGeoJson.mockResolvedValueOnce(ok(EXPORT))
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toBe('Download GeoJSON')
  })

  it('shows the error of a composition that it cannot export', async () => {
    vi.spyOn(useGeoDataStore(), 'exportGeoJson').mockResolvedValue(err({ code: 'EXPORT_NO_TERRITORY' }))
    const { button } = mountButton()

    await button.trigger('click')
    await flushPromises()
    expect(useUIStore().toasts).toMatchObject([{ type: 'error', error: { code: 'EXPORT_NO_TERRITORY' } }])
    expect(downloads).toEqual([])
  })

  it('reports an exception, such as a code that does not load, and shows a message', async () => {
    const unexpected = new Error('Importing a module script failed.')
    vi.spyOn(useGeoDataStore(), 'exportGeoJson').mockRejectedValue(unexpected)
    const reportError = vi.spyOn(useTelemetryStore(), 'reportError')
    const { button } = mountButton()

    await button.trigger('click')
    await flushPromises()
    expect(reportError.mock.calls).toEqual([[unexpected]])
    expect(useUIStore().toasts).toMatchObject([{ type: 'error' }])
    expect(button.attributes('disabled')).toBeUndefined()
  })
})
