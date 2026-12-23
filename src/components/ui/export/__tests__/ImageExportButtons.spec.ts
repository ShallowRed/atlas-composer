import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { ImageExportService } from '@/services/rendering/image-export-service'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import ImageExportButtons from '../ImageExportButtons.vue'

describe('imageExportButtons', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('reports the exception of an export, and shows a message', async () => {
    const unexpected = new Error('Canvas 2D context unavailable')
    vi.spyOn(ImageExportService, 'findMapSvg').mockImplementation(() => {
      throw unexpected
    })
    const reportError = vi.spyOn(useTelemetryStore(), 'reportError')

    await mount(ImageExportButtons, { global: { plugins: [i18n] } }).find('button').trigger('click')
    await flushPromises()

    expect(reportError.mock.calls).toEqual([[unexpected]])
    expect(useUIStore().toasts).toMatchObject([{ type: 'error' }])
  })

  it('disables buttons with a loading spinner while exporting and shows a success toast', async () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    let resolveExport!: (value: Blob) => void
    vi.spyOn(ImageExportService, 'findMapSvg').mockReturnValue(svg)
    const exportPng = vi.spyOn(ImageExportService, 'svgToPngBlob').mockImplementation(() => new Promise<Blob>((resolve) => {
      resolveExport = resolve
    }))
    URL.createObjectURL = vi.fn(() => 'blob:export')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)

    const wrapper = mount(ImageExportButtons, { global: { plugins: [i18n] } })
    const [svgButton, pngButton] = wrapper.findAll('button')

    await pngButton!.trigger('click')
    expect(exportPng).toHaveBeenCalledTimes(1)
    expect(pngButton!.attributes('disabled')).toBeDefined()
    expect(svgButton!.attributes('disabled')).toBeDefined()
    expect(pngButton!.attributes('aria-busy')).toBe('true')
    expect(pngButton!.find('.loading').exists()).toBe(true)

    // Duplicate clicks while pending are ignored
    await pngButton!.trigger('click')
    expect(exportPng).toHaveBeenCalledTimes(1)

    resolveExport(new Blob(['png'], { type: 'image/png' }))
    await flushPromises()

    expect(pngButton!.attributes('disabled')).toBeUndefined()
    expect(svgButton!.attributes('disabled')).toBeUndefined()
    expect(useUIStore().toasts[0]).toMatchObject({ type: 'success' })
  })
})
