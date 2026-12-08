import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { openView, startApplication } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useViewStore } from '@/stores/view'
import TerritorySelectionSection from '../TerritorySelectionSection.vue'

const FRANCE = 'france' as AtlasId

async function openFranceInEnglish() {
  i18n.global.locale.value = 'en'
  await startApplication(FRANCE)
  await useCompositionStore().initializeAtlas()
}

describe('territory selection section', () => {
  it('shows the territories that the unified view keeps under its title', async () => {
    await openFranceInEnglish()
    await openView('unified')
    const wrapper = mount(TerritorySelectionSection, { global: { plugins: [i18n] } })
    const title = () => wrapper.get('.collapse-title').text()

    expect(title()).toContain('Mainland only')

    useViewStore().territoryMode = 'all-territories'
    await nextTick()

    expect(title()).toContain('All territories')
  })

  it('shows its title alone in the custom composite, which lists its territories in the section', async () => {
    await openFranceInEnglish()
    await openView('composite-custom')
    const wrapper = mount(TerritorySelectionSection, { global: { plugins: [i18n] } })

    expect(wrapper.get('.collapse-title').text()).toBe(i18n.global.t('mode.select'))
  })
})
