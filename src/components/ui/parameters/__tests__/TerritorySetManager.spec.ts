import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { startApplication } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import TerritorySetManager from '../TerritorySetManager.vue'

const FRANCE = 'france' as AtlasId

async function mountInEnglish() {
  i18n.global.locale.value = 'en'
  await startApplication(FRANCE)
  await useCompositionStore().initializeAtlas()
  return mount(TerritorySetManager, { global: { plugins: [i18n] } })
}

describe('territorySetManager', () => {
  afterEach(() => {
    i18n.global.locale.value = 'en'
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows the collection sets in the locale chosen after the loading', async () => {
    const wrapper = await mountInEnglish()
    expect(wrapper.findAll('option').map(option => option.text())).toContain('Legal Status')

    i18n.global.locale.value = 'fr'
    await nextTick()

    expect(wrapper.findAll('option').map(option => option.text())).toContain('Statut juridique')
  })

  it('shows the collections in the locale chosen after the loading', async () => {
    const wrapper = await mountInEnglish()
    expect(wrapper.text()).toContain('Overseas Departments (DROM)')

    i18n.global.locale.value = 'fr'
    await nextTick()

    expect(wrapper.text()).toContain('Statut sui generis')
    expect(wrapper.text()).not.toContain('Overseas Departments (DROM)')
  })

  it('renders grouped checkboxes with selected counts, toggles territories, and spans long labels across columns', async () => {
    const wrapper = await mountInEnglish()
    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect(checkboxes.length).toBeGreaterThan(5)
    expect(wrapper.text()).toContain('5 / 5')
    expect(wrapper.text()).toContain('0 / 1')

    const labels = wrapper.findAll('label')
    const guadeloupeLabel = labels.find(label => label.text().includes('Guadeloupe'))!
    const guadeloupeCheckbox = guadeloupeLabel.get('input[type="checkbox"]')
    expect((guadeloupeCheckbox.element as HTMLInputElement).checked).toBe(true)
    expect(guadeloupeLabel.classes()).not.toContain('col-span-full')

    const spmLabel = labels.find(label => label.text().includes('Saint Pierre and Miquelon'))!
    expect(spmLabel.classes()).toContain('col-span-full')

    await guadeloupeCheckbox.trigger('change')
    await nextTick()

    expect((guadeloupeCheckbox.element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.text()).toContain('4 / 5')

    await guadeloupeCheckbox.trigger('change')
    await nextTick()

    expect((guadeloupeCheckbox.element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.text()).toContain('5 / 5')
  })
})
