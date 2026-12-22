import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it } from 'vitest'
import { changeScale, openCompositeWithContours } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useHistoryStore } from '@/stores/history'
import HistoryControls from '../HistoryControls.vue'

describe('history controls', () => {
  beforeEach(async () => {
    i18n.global.locale.value = 'en'
    await openCompositeWithContours('japan' as AtlasId)
    useAppStore().state = 'ready'
  })

  it('enables each button when it has a step to undo or to give back', async () => {
    const wrapper = mount(HistoryControls, { global: { plugins: [i18n] } })
    const [undo, redo] = wrapper.findAll('button')
    const disabled = () => [undo, redo].map(button => button!.attributes('disabled') !== undefined)

    expect([undo, redo].map(button => button!.attributes('aria-label'))).toEqual(['Undo', 'Redo'])
    expect(disabled()).toEqual([true, true])

    changeScale(2)
    useHistoryStore().record()
    await wrapper.vm.$nextTick()
    expect(disabled()).toEqual([false, true])

    await undo!.trigger('click')
    expect(disabled()).toEqual([true, false])

    await redo!.trigger('click')
    expect(disabled()).toEqual([false, true])
  })
})
