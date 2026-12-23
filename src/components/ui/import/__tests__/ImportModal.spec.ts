import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { ImportError } from '@/core/types/errors'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openAtlasWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import ImportModal from '../ImportModal.vue'

const CONFIG = { metadata: { atlasName: { en: 'Japan', fr: 'Japon' } }, territories: [] } as unknown as CompositeProjectionConfig
const MISMATCH: ImportError = { code: 'IMPORT_ATLAS_MISMATCH', importedAtlasId: 'portugal', currentAtlasId: 'france' }

async function openWithFile() {
  const wrapper = mount(ImportModal, {
    props: { modelValue: true },
    global: { plugins: [i18n], stubs: { teleport: true } },
  })
  const input = wrapper.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['{}'], 'config.json')] })
  await input.trigger('change')
  await flushPromises()
  return wrapper
}

function applyButton(wrapper: Awaited<ReturnType<typeof openWithFile>>) {
  return wrapper.findAll('button').find(button => button.text().includes(i18n.global.t('import.apply')))!
}

describe('importModal', () => {
  const initialLocale = i18n.global.locale.value

  beforeEach(async () => {
    // The cartographer of the atlas has the custom composite that a file applies to
    await openAtlasWithCartographer('france' as AtlasId)
    i18n.global.locale.value = 'en'
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    i18n.global.locale.value = initialLocale
  })

  it('shows the error of a refused file and keeps the button inactive', async () => {
    vi.spyOn(useCompositionStore(), 'readConfigurationFile').mockResolvedValue(err(MISMATCH))

    const wrapper = await openWithFile()

    expect(wrapper.text()).toContain('This configuration is for atlas portugal')
    expect(wrapper.text()).not.toContain(i18n.global.t('import.valid'))
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('lists each rule of an invalid file', async () => {
    vi.spyOn(useCompositionStore(), 'readConfigurationFile').mockResolvedValue(err({
      code: 'IMPORT_INVALID',
      issues: [{ code: 'PRESET_SCHEMA_MISSING_FIELD', path: 'version' }, { code: 'PRESET_SCHEMA_MISSING_FIELD', path: 'metadata' }],
    }))

    const wrapper = await openWithFile()

    expect(wrapper.findAll('li').map(item => item.text())).toEqual(['version is missing', 'metadata is missing'])
  })

  it('activates the button for an accepted file', async () => {
    vi.spyOn(useCompositionStore(), 'readConfigurationFile').mockResolvedValue(ok(CONFIG))

    const wrapper = await openWithFile()

    expect(wrapper.text()).toContain(i18n.global.t('import.valid'))
    expect(applyButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('shows the error of a failed application and disables the button', async () => {
    const compositionStore = useCompositionStore()
    vi.spyOn(compositionStore, 'readConfigurationFile').mockResolvedValue(ok(CONFIG))
    vi.spyOn(compositionStore, 'importConfiguration').mockResolvedValue(err({ code: 'IMPORT_APPLICATION_FAILED', reason: 'reason-x' }))

    const wrapper = await openWithFile()
    await applyButton(wrapper).trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('reason-x')
    expect(wrapper.text()).not.toContain(i18n.global.t('import.valid'))
    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('shows the name of the atlas of the file in the language of the interface', async () => {
    vi.spyOn(useCompositionStore(), 'readConfigurationFile').mockResolvedValue(ok(CONFIG))
    i18n.global.locale.value = 'fr'

    const wrapper = await openWithFile()

    expect(wrapper.find('dd').text()).toBe('Japon')
  })

  it('keeps the button inactive without a custom composite to apply the file to', async () => {
    await startApplication('france' as AtlasId)
    vi.spyOn(useCompositionStore(), 'readConfigurationFile').mockResolvedValue(ok(CONFIG))

    const wrapper = await openWithFile()

    expect(applyButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('applies the file after the confirmation when the composition holds a traced zone', async () => {
    const compositionStore = useCompositionStore()
    vi.spyOn(compositionStore, 'readConfigurationFile').mockResolvedValue(ok(CONFIG))
    const importConfiguration = vi.spyOn(compositionStore, 'importConfiguration').mockResolvedValue(ok(undefined))
    useCompositionEntriesStore().setEntries([{ code: 'ZZ-1' as TerritoryCode, name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] }])

    const wrapper = await openWithFile()
    await applyButton(wrapper).trigger('click')
    await flushPromises()
    expect(importConfiguration).not.toHaveBeenCalled()

    useCompositionLossGuard().answer(true)
    await flushPromises()
    expect(importConfiguration).toHaveBeenCalledOnce()
  })

  it('keeps the file input keyboard-reachable and formats the file size in the active locale', async () => {
    vi.spyOn(useCompositionStore(), 'readConfigurationFile').mockResolvedValue(ok(CONFIG))
    const wrapper = mount(ImportModal, {
      props: { modelValue: true },
      global: { plugins: [i18n] },
      attachTo: document.body,
    })

    const dialog = document.body.querySelector('dialog')!
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!
    expect(input.classList.contains('sr-only')).toBe(true)
    expect(input.classList.contains('hidden')).toBe(false)

    // Dragging over a child inside the drop zone keeps the dragging highlight
    const dropZone = dialog.querySelector<HTMLElement>('.card-dash')!
    dropZone.dispatchEvent(new MouseEvent('dragover', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(dropZone.classList.contains('bg-base-200')).toBe(true)
    dropZone.dispatchEvent(new MouseEvent('dragleave', { bubbles: true, relatedTarget: dropZone.querySelector('p') }))
    await flushPromises()
    expect(dropZone.classList.contains('bg-base-200')).toBe(true)
    dropZone.dispatchEvent(new MouseEvent('dragleave', { bubbles: true, relatedTarget: null }))
    await flushPromises()
    expect(dropZone.classList.contains('bg-base-200')).toBe(false)

    i18n.global.locale.value = 'fr'
    Object.defineProperty(input, 'files', { value: [new File(['a'.repeat(2048)], 'config.json')] })
    input.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(dialog.textContent).toContain('2,00 Ko')
    wrapper.unmount()
  })
})
