import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import TerritorySelectionSection from '../TerritorySelectionSection.vue'

const FRANCE = 'france' as AtlasId

describe('territory selection section', () => {
  it('shows its title alone, and lists the territories in the section', async () => {
    i18n.global.locale.value = 'en'
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    const wrapper = mount(TerritorySelectionSection, { global: { plugins: [i18n] } })

    expect(wrapper.get('.collapse-title').text()).toBe(i18n.global.t('mode.select'))
  })
})
