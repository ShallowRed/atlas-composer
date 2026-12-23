import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { openCompositeWithContours, openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import ImportModal from '@/components/ui/import/ImportModal.vue'
import PresetSelector from '@/components/ui/presets/PresetSelector.vue'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import { getAtlasPresets } from '@/core/atlases/registry'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAppStore } from '@/stores/app'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import AtlasStep from '../AtlasStep.vue'
import NewCompositionModal from '../NewCompositionModal.vue'

const FRANCE = 'france' as AtlasId
const ZONE: [[number, number], [number, number]] = [[5, 43.5], [16, 48.5]]

function mountStep() {
  i18n.global.locale.value = 'en'
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { render: () => null } }] })
  return mount(AtlasStep, { global: { plugins: [i18n, router] }, attachTo: document.body })
}

type Step = ReturnType<typeof mountStep>

const choices = (wrapper: Step) => wrapper.get('section').findAll('button')
const choice = (wrapper: Step, title: string) => choices(wrapper).find(button => button.text().startsWith(title))!
const chosen = (wrapper: Step) => choices(wrapper).filter(button => button.attributes('aria-current') === 'true').map(button => button.text())
const buttonNamed = (wrapper: Step, name: string) => wrapper.findAll('button').find(button => button.text().includes(name))
const atlasCards = () => [...document.body.querySelectorAll<HTMLButtonElement>('.modal-box ul button')]

async function openAtlas() {
  await startApplication(FRANCE)
  await useCompositionStore().initializeAtlas()
  await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
}

async function chooseInPicker(name: string) {
  await nextTick()
  atlasCards().find(card => card.textContent?.includes(name))!.click()
  await flushPromises()
}

describe('atlas step', () => {
  afterEach(() => {
    useCompositionLossGuard().answer(false)
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('marks the open atlas with its name, and offers its layouts and a new composition', async () => {
    await openAtlas()
    const wrapper = mountStep()

    expect(choices(wrapper).map(button => button.attributes('type'))).toEqual(['button', 'button', 'button'])
    expect(chosen(wrapper)).toHaveLength(1)
    expect(chosen(wrapper)[0]).toContain('An atlas')
    expect(chosen(wrapper)[0]).toContain('France')
    expect(wrapper.findComponent(PresetSelector).exists()).toBe(true)
    expect(buttonNamed(wrapper, 'New composition')).toBeDefined()
  })

  it('marks the free world, and offers the file without layouts nor new composition', async () => {
    await openFreeWorldWithCartographer()
    const wrapper = mountStep()

    expect(chosen(wrapper)).toHaveLength(1)
    expect(chosen(wrapper)[0]).toContain('Free world')
    expect(choice(wrapper, 'A file').exists()).toBe(true)
    expect(wrapper.findComponent(PresetSelector).exists()).toBe(false)
    expect(buttonNamed(wrapper, 'New composition')).toBeUndefined()
  })

  it('leaves the step once the free world opens from an atlas', async () => {
    await openAtlas()
    const openFreeWorld = vi.spyOn(useCompositionStore(), 'openFreeWorld').mockImplementation(async () => {
      useAtlasStore().selectedAtlasId = FREE_WORLD_ATLAS_ID
    })
    const wrapper = mountStep()

    await choice(wrapper, 'Free world').trigger('click')
    await flushPromises()

    expect(openFreeWorld).toHaveBeenCalledOnce()
    expect(wrapper.emitted('leave')).toEqual([[]])
  })

  it('stays on the step when the free world fails to open', async () => {
    await openAtlas()
    vi.spyOn(useCompositionStore(), 'openFreeWorld').mockResolvedValue()
    const wrapper = mountStep()

    await choice(wrapper, 'Free world').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('leave')).toBeUndefined()
  })

  it('opens the window of the atlases from the free world, and opens the chosen atlas without leaving the step', async () => {
    await openFreeWorldWithCartographer()
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountStep()

    await choice(wrapper, 'An atlas').trigger('click')
    await chooseInPicker('France')

    expect(selectAtlas).toHaveBeenCalledWith(FRANCE)
    expect(wrapper.emitted('leave')).toBeUndefined()
  })

  it('changes nothing when the open atlas is chosen again', async () => {
    await openAtlas()
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountStep()

    await choice(wrapper, 'An atlas').trigger('click')
    await chooseInPicker('France')

    expect(selectAtlas).not.toHaveBeenCalled()
  })

  it('does nothing when the free world is chosen in the free world, and keeps it when the window closes without choice', async () => {
    await openFreeWorldWithCartographer()
    const openFreeWorld = vi.spyOn(useCompositionStore(), 'openFreeWorld').mockResolvedValue()
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountStep()

    await choice(wrapper, 'Free world').trigger('click')
    await choice(wrapper, 'An atlas').trigger('click')
    await nextTick()
    document.body.querySelector<HTMLButtonElement>('.modal-box button[aria-label]')!.click()
    await flushPromises()

    expect(openFreeWorld).not.toHaveBeenCalled()
    expect(selectAtlas).not.toHaveBeenCalled()
    expect(wrapper.emitted('leave')).toBeUndefined()
    expect(chosen(wrapper)[0]).toContain('Free world')
  })

  it('opens an atlas after the confirmation when the free world holds a traced zone', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone(ZONE)
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountStep()

    await choice(wrapper, 'An atlas').trigger('click')
    await chooseInPicker('France')
    expect(useCompositionLossGuard().pendingMessage.value).toBe('Opening this atlas replaces the composition and its traced zones.')
    expect(selectAtlas).not.toHaveBeenCalled()

    useCompositionLossGuard().answer(true)
    await flushPromises()
    expect(selectAtlas).toHaveBeenCalledWith(FRANCE)
  })

  it('opens the free world after the confirmation when the atlas holds a traced zone', async () => {
    await openCompositeWithContours(FRANCE)
    useCompositionStore().addZone(ZONE)
    const openFreeWorld = vi.spyOn(useCompositionStore(), 'openFreeWorld').mockResolvedValue()
    const wrapper = mountStep()

    await choice(wrapper, 'Free world').trigger('click')
    await flushPromises()
    expect(useCompositionLossGuard().pendingMessage.value).toBe('Opening the free world replaces the composition and its traced zones.')
    expect(openFreeWorld).not.toHaveBeenCalled()

    useCompositionLossGuard().answer(true)
    await flushPromises()
    expect(openFreeWorld).toHaveBeenCalledOnce()
  })

  it('asks nothing for a choice without effect, though a zone exists', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone(ZONE)
    const wrapper = mountStep()

    await choice(wrapper, 'Free world').trigger('click')
    await flushPromises()
    expect(useCompositionLossGuard().pendingMessage.value).toBeNull()
    wrapper.unmount()

    await openCompositeWithContours(FRANCE)
    useCompositionStore().addZone(ZONE)
    const atlas = mountStep()

    await choice(atlas, 'An atlas').trigger('click')
    await chooseInPicker('France')
    expect(useCompositionLossGuard().pendingMessage.value).toBeNull()
  })

  it('stays on the step after a chosen layout', async () => {
    await openAtlas()
    vi.spyOn(useCompositionStore(), 'loadPreset').mockResolvedValue(ok(undefined))
    const presetId = getAtlasPresets(FRANCE).at(-1)!.id
    const wrapper = mountStep()

    wrapper.findComponent(PresetSelector).findComponent(DropdownControl).vm.$emit('update:modelValue', presetId)
    await flushPromises()

    expect(useCompositionStore().loadPreset).toHaveBeenCalledWith({ presetId })
    expect(wrapper.emitted('leave')).toBeUndefined()
  })

  it('leaves the step after Continue, an imported file and a composed composition', async () => {
    await openAtlas()
    const wrapper = mountStep()

    await buttonNamed(wrapper, 'Continue')!.trigger('click')
    expect(wrapper.emitted('leave')).toHaveLength(1)

    await choice(wrapper, 'A file').trigger('click')
    expect(wrapper.findComponent(ImportModal).props('modelValue')).toBe(true)
    wrapper.findComponent(ImportModal).vm.$emit('imported', {})
    expect(wrapper.emitted('leave')).toHaveLength(2)

    await buttonNamed(wrapper, 'New composition')!.trigger('click')
    expect(wrapper.findComponent(NewCompositionModal).props('modelValue')).toBe(true)
    wrapper.findComponent(NewCompositionModal).vm.$emit('composed')
    expect(wrapper.emitted('leave')).toHaveLength(3)
  })

  it('turns off Continue, the layouts and the new composition while an atlas loads, and shows the loading on the atlas', async () => {
    await openAtlas()
    const wrapper = mountStep()
    expect(choice(wrapper, 'An atlas').find('.loading').exists()).toBe(false)

    useAppStore().startLoadingAtlas()
    await nextTick()

    expect(buttonNamed(wrapper, 'Continue')!.attributes('disabled')).toBeDefined()
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    expect(buttonNamed(wrapper, 'New composition')!.element.closest('fieldset[disabled]')).not.toBeNull()
    expect(choice(wrapper, 'An atlas').find('.loading').exists()).toBe(true)
  })

  it('turns off the layouts and the new composition after a failed opening, and keeps the choice of an atlas', async () => {
    await startApplication(FRANCE)
    vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId: 'none' }))
    await useCompositionStore().startMapView()
    const wrapper = mountStep()

    expect(useAppStore().showSkeleton).toBe(false)
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    expect(choice(wrapper, 'An atlas').attributes('disabled')).toBeUndefined()
    expect(choice(wrapper, 'Free world').attributes('disabled')).toBeUndefined()
  })

  it('marks dialog-launching choices and shows loading on Free world when opening it', async () => {
    await openAtlas()
    let resolveWorld!: () => void
    vi.spyOn(useCompositionStore(), 'openFreeWorld').mockImplementation(() => new Promise<void>((resolve) => {
      resolveWorld = resolve
    }))
    const wrapper = mountStep()

    expect(choice(wrapper, 'An atlas').attributes('aria-haspopup')).toBe('dialog')
    expect(choice(wrapper, 'A file').attributes('aria-haspopup')).toBe('dialog')
    expect(choice(wrapper, 'Free world').attributes('aria-haspopup')).toBeUndefined()

    await choice(wrapper, 'Free world').trigger('click')
    await nextTick()
    expect(choice(wrapper, 'Free world').find('.loading').exists()).toBe(true)
    expect(choice(wrapper, 'An atlas').find('.loading').exists()).toBe(false)

    resolveWorld()
    await flushPromises()
    expect(choice(wrapper, 'Free world').find('.loading').exists()).toBe(false)
  })
})
