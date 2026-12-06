import type { AtlasId, TerritoryCode } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours, openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import ImportControls from '@/components/ui/import/ImportControls.vue'
import PresetSelector from '@/components/ui/presets/PresetSelector.vue'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import CompositeCustomControls from '../CompositeCustomControls.vue'
import ProposalControls from '../ProposalControls.vue'
import ProposalOptionsControls from '../ProposalOptionsControls.vue'

const JAPAN = 'japan' as AtlasId
const MAIN = 'JP-MAIN' as TerritoryCode
const RYUKYU = 'JP-RYU' as TerritoryCode

async function openJapanInEnglish() {
  i18n.global.locale.value = 'en'
  await openCompositeWithContours(JAPAN)
}

describe('proposal controls', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows the arrangement and the scale of a proposal, and turns them off with a message once a territory is adjusted', async () => {
    await openJapanInEnglish()
    const wrapper = mount(ProposalControls, { global: { plugins: [i18n] }, attachTo: document.body })

    expect(wrapper.text()).toContain('New composition')
    expect(wrapper.text()).not.toContain('Arrangement')

    useCompositionStore().startProposal([MAIN, RYUKYU], { arrangement: 'insets-right', scaleMode: 'readable' })
    await nextTick()

    expect(wrapper.text()).toContain('Arrangement')
    expect(wrapper.text()).toContain('Insets on the right')
    expect(wrapper.text()).not.toContain('Composition adjusted by hand')

    useParameterStore().setTerritoryParameter(RYUKYU, 'scaleMultiplier', 2)
    await nextTick()

    expect(wrapper.text()).toContain('Composition adjusted by hand')
    expect(wrapper.findAll('fieldset button').every(button => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('composes the proposal again in the arrangement chosen in the panel', async () => {
    await openJapanInEnglish()
    useCompositionStore().startProposal([MAIN, RYUKYU], { arrangement: 'insets-right', scaleMode: 'readable' })
    const wrapper = mount(ProposalControls, { global: { plugins: [i18n] }, attachTo: document.body })

    wrapper.findComponent(ProposalOptionsControls).vm.$emit('update:arrangement', 'insets-bottom')
    await nextTick()

    expect(usePresetDefaultsStore().proposal).toMatchObject({ codes: [MAIN, RYUKYU], arrangement: 'insets-bottom', scaleMode: 'readable' })
  })
  it('hides the new composition in the free world, which has no catalogue', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const wrapper = mount(ProposalControls, { global: { plugins: [i18n] }, attachTo: document.body })

    expect(wrapper.text()).not.toContain('New composition')
  })

  it('chooses the main map of the free world among the zones, by number, until a zone is adjusted', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const wrapper = mount(ProposalControls, { global: { plugins: [i18n] }, attachTo: document.body })
    const mainMap = () => wrapper.findAllComponents(DropdownControl).find(control => control.props('label') === 'Main map')
    expect(mainMap()).toBeUndefined()

    const small = useCompositionStore().addZone([[-62, 15.8], [-61, 16.6]])
    const wide = useCompositionStore().addZone([[-90, 7], [-58, 28]])
    await nextTick()
    const options = [{ value: 'none', label: 'None' }, { value: small, label: 'Zone 1' }, { value: wide, label: 'Zone 2' }]
    expect(mainMap()!.props()).toMatchObject({ modelValue: 'none', options, disabled: false })

    mainMap()!.vm.$emit('update:modelValue', small)
    await nextTick()
    expect(mainMap()!.props()).toMatchObject({ modelValue: small, options })

    mainMap()!.vm.$emit('update:modelValue', 'none')
    useParameterStore().setTerritoryParameter(small, 'scaleMultiplier', 2)
    await nextTick()
    expect(mainMap()!.props()).toMatchObject({ modelValue: 'none', disabled: true })
  })

  it('shows no main map in an atlas', async () => {
    await openJapanInEnglish()
    useCompositionStore().startProposal([MAIN, RYUKYU], { arrangement: 'insets-right', scaleMode: 'readable' })
    const wrapper = mount(ProposalControls, { global: { plugins: [i18n] }, attachTo: document.body })

    expect(wrapper.text()).toContain('Arrangement')
    expect(wrapper.text()).not.toContain('Main map')
  })

  it('hides the preset layouts in the free world, which has no preset, and keeps the import', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    // The application shows its loading for a minimum time before it is ready
    await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
    const wrapper = mount(CompositeCustomControls, { global: { plugins: [i18n] }, attachTo: document.body })

    expect(wrapper.findComponent(PresetSelector).exists()).toBe(false)
    expect(wrapper.findComponent(ImportControls).exists()).toBe(true)
    expect(wrapper.text()).toContain('Trace a zone on the world to start the composition.')
  })
})
