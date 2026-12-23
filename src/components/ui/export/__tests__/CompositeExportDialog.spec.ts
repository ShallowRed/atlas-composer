import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useTelemetryStore } from '@/stores/telemetry'
import { useUIStore } from '@/stores/ui'
import CompositeExportDialog from '../CompositeExportDialog.vue'

const createObjectURL = vi.fn((_blob: Blob) => 'blob:export')
const writeText = vi.fn(async () => undefined)

function open() {
  return mount(CompositeExportDialog, {
    props: { modelValue: true },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
}

function clickButton(wrapper: ReturnType<typeof open>, key: 'export.downloadFile' | 'export.copyToClipboard') {
  return wrapper.findAll('button').find(button => button.text().includes(i18n.global.t(key)))!.trigger('click')
}

describe('compositeExportDialog', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = vi.fn()
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })

  afterEach(() => {
    i18n.global.locale.value = 'en'
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    createObjectURL.mockClear()
    writeText.mockClear()
  })

  describe.each([['export.downloadFile', 'download'], ['export.copyToClipboard', 'copy']] as const)('%s', (button, method) => {
    it('shows an inline error and disables actions when the export is not available', async () => {
      vi.spyOn(useGeoDataStore(), 'exportConfiguration').mockReturnValue(err({ code: 'EXPORT_NOT_AVAILABLE' }))
      const countAction = vi.spyOn(useTelemetryStore(), 'countAction')
      const wrapper = open()

      const actionButton = wrapper.findAll('button').find(candidate => candidate.text().includes(i18n.global.t(button)))!
      expect(actionButton.attributes('disabled')).toBeDefined()
      expect(wrapper.get('[role="alert"]').text()).toContain(i18n.global.t('errors.export.notAvailable'))

      await clickButton(wrapper, button)
      await flushPromises()

      expect(createObjectURL).not.toHaveBeenCalled()
      expect(writeText).not.toHaveBeenCalled()
      expect(countAction).not.toHaveBeenCalled()
    })

    it('reports and counts a success when the export is available', async () => {
      vi.spyOn(useGeoDataStore(), 'exportConfiguration').mockReturnValue(ok({ version: '1.2' } as CompositeProjectionConfig))
      const countAction = vi.spyOn(useTelemetryStore(), 'countAction')
      const wrapper = open()

      await clickButton(wrapper, button)
      await flushPromises()

      expect(createObjectURL.mock.calls.length + writeText.mock.calls.length).toBe(1)
      expect(useUIStore().toasts[0]).toMatchObject({ type: 'success' })
      expect(countAction.mock.calls.map(([action]) => action)).toEqual([{ name: 'map-exported', format: 'json', method }])
    })
  })

  it('reports the exception of a download, and not the refusal of the clipboard', async () => {
    vi.spyOn(useGeoDataStore(), 'exportConfiguration').mockReturnValue(ok({ version: '1.2' } as CompositeProjectionConfig))
    const reportError = vi.spyOn(useTelemetryStore(), 'reportError')
    const unexpected = new Error('Unexpected')
    createObjectURL.mockImplementationOnce(() => {
      throw unexpected
    })
    writeText.mockRejectedValueOnce(new DOMException('refused', 'NotAllowedError'))
    const wrapper = open()

    await clickButton(wrapper, 'export.copyToClipboard')
    await flushPromises()
    expect(reportError).not.toHaveBeenCalled()

    await clickButton(wrapper, 'export.downloadFile')
    expect(reportError.mock.calls).toEqual([[unexpected]])
  })

  it('toggles syntax-highlighted preview with metadata and resets it when the dialog closes', async () => {
    i18n.global.locale.value = 'en'
    const sample = { version: '1.2', referenceScale: 2700, empty: null, flag: true } as unknown as CompositeProjectionConfig
    vi.spyOn(useGeoDataStore(), 'exportConfiguration').mockReturnValue(ok(sample))
    const wrapper = mount(CompositeExportDialog, {
      props: { modelValue: true },
      global: { plugins: [i18n] },
      attachTo: document.body,
    })
    const dialog = () => document.body.querySelector('dialog')!
    const previewButton = () => [...dialog().querySelectorAll('button')].find(candidate => candidate.hasAttribute('aria-controls'))!

    expect(previewButton().getAttribute('aria-expanded')).toBe('false')
    previewButton().click()
    await flushPromises()
    expect(previewButton().getAttribute('aria-expanded')).toBe('true')

    const preview = dialog().querySelector(`#${previewButton().getAttribute('aria-controls')}`)!
    expect(preview.querySelector('.mockup-code')).toBeNull()
    expect(preview.querySelectorAll('button')).toHaveLength(0)
    expect(preview.textContent).toContain('JSON')
    expect(preview.textContent).toContain('6 lines')
    expect(preview.textContent).toContain('KB')
    expect(preview.querySelector('code')?.textContent).toBe(JSON.stringify(sample, null, 2))
    expect(preview.querySelector('.json-key')?.textContent).toBe('"version"')
    expect(preview.querySelector('.json-string')?.textContent).toBe('"1.2"')
    expect(preview.querySelector('.json-number')?.textContent).toBe('2700')
    expect([...preview.querySelectorAll('.json-keyword')].map(node => node.textContent)).toEqual(['null', 'true'])

    i18n.global.locale.value = 'fr'
    await flushPromises()
    expect(preview.textContent).toContain('6 lignes')
    expect(preview.textContent).toContain('Ko')

    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true })
    expect(previewButton().getAttribute('aria-expanded')).toBe('false')
    wrapper.unmount()
  })

  it('downloads the file of format 1.2 with the proposal, without the reference and the zones of a layout', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone([[-10, 35], [30, 60]])
    // The zone counts as a zone of a layout, so that the saved composition lists it
    useCompositionEntriesStore().layoutZoneCodes = [...useCompositionEntriesStore().zoneCodes]
    const saved = useGeoDataStore().exportConfiguration()
    expect(saved.ok && Object.keys(saved.value.editor ?? {}).sort()).toEqual(['layoutZones', 'proposal', 'reference'])
    const wrapper = open()

    await clickButton(wrapper, 'export.downloadFile')
    const file = JSON.parse(await createObjectURL.mock.calls[0]![0].text()) as CompositeProjectionConfig

    expect(file.version).toBe('1.2')
    expect(file.editor).toEqual({ proposal: expect.objectContaining({ codes: ['ZZ-1'] }) })
  })
})
