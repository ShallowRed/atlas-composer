import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openCompositeWithContours, startApplication } from '@/__tests__/composite-utils'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { err, ok } from '@/core/types/result'
import { parseSharedLink } from '@/core/view'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import DropdownControl from '../../forms/DropdownControl.vue'
import PresetSelector from '../PresetSelector.vue'

vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }),
}))

const FRANCE = 'france' as AtlasId
const PRESET = 'france-inhabited-equal' as PresetId

async function selectPreset() {
  const wrapper = mount(PresetSelector)
  const dropdown = wrapper.findComponent(DropdownControl)
  dropdown.vm.$emit('update:modelValue', PRESET)
  await flushPromises()
  return dropdown
}

describe('presetSelector', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the preset that the store loaded', async () => {
    await startApplication(FRANCE)
    vi.spyOn(useCompositionStore(), 'loadPreset').mockImplementation(async ({ presetId }) => {
      usePresetDefaultsStore().storePresetId(presetId)
      return ok(undefined)
    })

    const dropdown = await selectPreset()

    expect(dropdown.props('modelValue')).toBe(PRESET)
  })

  it('shows a preset opened from a shared link and shows nothing when presetId is cleared', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().startMapView(parseSharedLink({ atlas: 'france', preset: PRESET }))

    const wrapper = mount(PresetSelector)
    const dropdown = wrapper.findComponent(DropdownControl)
    expect(dropdown.props('modelValue')).toBe(PRESET)

    usePresetDefaultsStore().storePresetId(null)
    await flushPromises()
    expect(dropdown.props('modelValue')).toBe('')
  })

  it('leaves a preset that the store dropped after a change of atlas', async () => {
    await startApplication(FRANCE)
    vi.spyOn(useCompositionStore(), 'loadPreset').mockImplementation(async () => {
      useAtlasStore().selectedAtlasId = 'usa' as AtlasId
      return ok(undefined)
    })

    const dropdown = await selectPreset()

    expect(dropdown.props('modelValue')).not.toBe(PRESET)
  })

  it('shows no preset during a proposal, and the preset chosen after it', async () => {
    await openCompositeWithContours('japan' as AtlasId)
    useCompositionStore().startProposal(['JP-MAIN' as TerritoryCode, 'JP-RYU' as TerritoryCode], { arrangement: 'insets-right', scaleMode: 'readable' })
    const wrapper = mount(PresetSelector)
    const dropdown = wrapper.findComponent(DropdownControl)

    expect(dropdown.props('modelValue')).toBe('')

    dropdown.vm.$emit('update:modelValue', 'japan-adjusted')
    await vi.waitFor(() => expect(usePresetDefaultsStore().proposal).toBeNull())
    await flushPromises()

    expect(dropdown.props('modelValue')).toBe('japan-adjusted')
  })

  it('loads the layout after the confirmation when the composition holds a traced zone, and not after Cancel', async () => {
    await startApplication(FRANCE)
    const loadPreset = vi.spyOn(useCompositionStore(), 'loadPreset').mockResolvedValue(ok(undefined))
    useCompositionEntriesStore().setEntries([{ code: 'ZZ-1' as TerritoryCode, name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] }])

    await selectPreset()
    useCompositionLossGuard().answer(false)
    await flushPromises()
    expect(loadPreset).not.toHaveBeenCalled()

    await selectPreset()
    useCompositionLossGuard().answer(true)
    await flushPromises()
    expect(loadPreset).toHaveBeenCalledOnce()
  })

  it('clears a previous load error when the selected atlas changes', async () => {
    await startApplication(FRANCE)
    vi.spyOn(useCompositionStore(), 'loadPreset').mockResolvedValue(err({ code: 'PRESET_UNKNOWN', presetId: PRESET }))
    const wrapper = mount(PresetSelector)
    wrapper.findComponent(DropdownControl).vm.$emit('update:modelValue', PRESET)
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    useAtlasStore().selectedAtlasId = 'japan' as AtlasId
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
