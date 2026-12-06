import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import AtlasConfigSection from '../AtlasConfigSection.vue'

const FRANCE = 'france' as AtlasId

function mountSection() {
  i18n.global.locale.value = 'en'
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { render: () => null } }] })
  return mount(AtlasConfigSection, { global: { plugins: [i18n, router] }, attachTo: document.body })
}

const startButtons = (wrapper: ReturnType<typeof mountSection>) => wrapper.findAll('[role="group"] button')
const startButton = (wrapper: ReturnType<typeof mountSection>, label: string) => startButtons(wrapper).find(button => button.text() === label)!
function checked(wrapper: ReturnType<typeof mountSection>) {
  return startButtons(wrapper).filter(button => button.attributes('aria-pressed') === 'true').map(button => button.text())
}
const atlasButton = (wrapper: ReturnType<typeof mountSection>) => wrapper.find('button[aria-label^="Choose an atlas"]')
const atlasCards = () => [...document.body.querySelectorAll<HTMLButtonElement>('.modal-box ul button')]

describe('starting point and atlas window', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('shows the atlas, its button and the view selector in an atlas', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    const wrapper = mountSection()

    expect(checked(wrapper)).toEqual(['Atlas'])
    expect(atlasButton(wrapper).text()).toContain('France')
    expect(wrapper.text()).toContain('Custom composite')
  })

  it('shows the starting point alone in the free world', async () => {
    await openFreeWorldWithCartographer()
    const wrapper = mountSection()

    expect(checked(wrapper)).toEqual(['Free world'])
    expect(atlasButton(wrapper).exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Custom composite')
  })

  it('opens the free world from an atlas', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    const openFreeWorld = vi.spyOn(useCompositionStore(), 'openFreeWorld').mockResolvedValue()
    const wrapper = mountSection()

    await startButton(wrapper, 'Free world').trigger('click')

    expect(openFreeWorld).toHaveBeenCalledOnce()
  })

  it('opens the window of the atlases from the free world, and opens the chosen atlas', async () => {
    await openFreeWorldWithCartographer()
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountSection()

    await startButton(wrapper, 'Atlas').trigger('click')
    await nextTick()
    atlasCards().find(card => card.textContent?.includes('France'))!.click()

    expect(selectAtlas).toHaveBeenCalledWith(FRANCE)
  })

  it('changes nothing when the open atlas is chosen again outside the free world', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountSection()

    await atlasButton(wrapper).trigger('click')
    await nextTick()
    atlasCards().find(card => card.textContent?.includes('France'))!.click()

    expect(selectAtlas).not.toHaveBeenCalled()
  })

  it('does nothing when the free world is pressed in the free world, and keeps it when the window closes without choice', async () => {
    await openFreeWorldWithCartographer()
    const openFreeWorld = vi.spyOn(useCompositionStore(), 'openFreeWorld').mockResolvedValue()
    const selectAtlas = vi.spyOn(useCompositionStore(), 'selectAtlas').mockResolvedValue()
    const wrapper = mountSection()

    await startButton(wrapper, 'Free world').trigger('click')
    await startButton(wrapper, 'Atlas').trigger('click')
    await nextTick()
    document.body.querySelector<HTMLButtonElement>('.modal-box button[aria-label]')!.click()
    await nextTick()

    expect(openFreeWorld).not.toHaveBeenCalled()
    expect(selectAtlas).not.toHaveBeenCalled()
    expect(checked(wrapper)).toEqual(['Free world'])
  })

  it('gives the width of the section to the button of the atlas', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    const wrapper = mountSection()

    expect(atlasButton(wrapper).classes()).toContain('lg:w-56')
  })
})
