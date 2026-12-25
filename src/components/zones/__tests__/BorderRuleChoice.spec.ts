import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useBordersStore } from '@/stores/borders'
import { useCompositionStore } from '@/stores/composition'
import BorderRuleChoice from '../BorderRuleChoice.vue'

describe('borderRuleChoice', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('changes the rule of the composition and its note, and waits for the end of an opening', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    useAppStore().state = 'ready'
    const wrapper = mount(BorderRuleChoice, { global: { plugins: [i18n] } })
    const radios = wrapper.findAll<HTMLInputElement>('input[type="radio"]')

    expect(radios.map(radio => radio.element.checked)).toEqual([true, false])
    expect(wrapper.get('details').text()).toContain('Crimea is drawn with Russia')

    await radios[1]!.setValue()
    expect(useBordersStore().rule).toBe('un-maps')
    expect(wrapper.get('details').text()).toContain('Crimea is drawn with Ukraine')

    useCompositionStore().isInitializing = true
    await nextTick()
    expect(radios.map(radio => radio.element.disabled)).toEqual([true, true])
  })
})
