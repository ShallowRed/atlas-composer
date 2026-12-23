import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { BASEMAP_SOURCES } from '@/core/basemap'
import i18n from '@/i18n'
import { useUIStore } from '@/stores/ui'
import DisplayOptionsSection from '../DisplayOptionsSection.vue'

function mountSection() {
  return mount(DisplayOptionsSection, { global: { plugins: [i18n] } })
}

describe('display options section', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  // scripts/render-basemap-cache.ts reaches the basemap by these radios
  it('offers each basemap as a radio named basemap in a radio group', async () => {
    const wrapper = mountSection()
    const radios = wrapper.findAll('[role="radiogroup"] label input[type="radio"][name="basemap"]')

    expect(radios.map(radio => radio.attributes('value'))).toEqual([...BASEMAP_SOURCES])

    await wrapper.get('input[name="basemap"][value="streets"]').setValue()

    expect(useUIStore().basemap).toBe('streets')
  })

  it('switches the borders, the limits and the graticule', async () => {
    const uiStore = useUIStore()
    const wrapper = mountSection()
    const [, borders, limits, graticule] = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')

    expect([borders!.element.checked, limits!.element.checked, graticule!.element.checked])
      .toEqual([uiStore.showCompositionBorders, uiStore.showMapLimits, uiStore.showGraticule])

    await borders!.setValue(false)
    await limits!.setValue(false)
    await graticule!.setValue(true)

    expect([uiStore.showCompositionBorders, uiStore.showMapLimits, uiStore.showGraticule]).toEqual([false, false, true])
  })

  it('switches the outlines over a basemap, and shows them as on without one', async () => {
    const uiStore = useUIStore()
    const wrapper = mountSection()
    const outlines = wrapper.get<HTMLInputElement>('input[type="checkbox"]')
    expect([outlines.element.checked, outlines.element.disabled]).toEqual([true, false])

    await outlines.setValue(false)
    expect(uiStore.showOutlines).toBe(false)

    uiStore.basemap = 'none'
    await nextTick()
    expect([outlines.element.checked, outlines.element.disabled]).toEqual([true, true])
    expect(uiStore.showOutlines).toBe(false)
  })

  it('renders toggles without unnamed fieldsets at full contrast and compact mobile basemap tabs', () => {
    const wrapper = mountSection()

    expect(wrapper.find('fieldset').exists()).toBe(false)
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']))
    expect(wrapper.findAll('[role="radiogroup"] label.tab').every(tab => tab.classes().includes('flex-nowrap') && tab.classes().includes('whitespace-nowrap') && tab.classes().includes('max-sm:px-2'))).toBe(true)

    const toggles = wrapper.findAll('input[type="checkbox"]')
    expect(toggles.every(toggle => toggle.classes().includes('toggle-sm'))).toBe(true)
    expect(toggles.every(toggle => toggle.element.parentElement?.classList.contains('text-base-content'))).toBe(true)
  })
})
