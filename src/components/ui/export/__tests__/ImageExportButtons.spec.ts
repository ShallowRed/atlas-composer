import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { ImageExportService } from '@/services/rendering/image-export-service'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import ImageExportButtons from '../ImageExportButtons.vue'

afterEach(() => vi.restoreAllMocks())

it('reports the exception of an export, and shows a message', async () => {
  setActivePinia(createPinia())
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
