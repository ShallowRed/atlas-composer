import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import StepNav from '../StepNav.vue'

describe('step nav', () => {
  it('marks the current step, and gives each step a button that the tab key reaches', async () => {
    i18n.global.locale.value = 'en'
    const wrapper = mount(StepNav, { props: { step: 'composition' }, global: { plugins: [i18n] } })
    const buttons = wrapper.findAll('nav ol li button')

    expect(buttons.map(button => button.find('span').text())).toEqual(['1 · Zones', '2 · Composition', 'Export'])
    expect(buttons.map(button => button.attributes('aria-current'))).toEqual([undefined, 'step', undefined])
    expect(buttons.every(button => button.attributes('type') === 'button' && button.attributes('tabindex') === undefined)).toBe(true)

    await buttons[2]!.trigger('click')
    expect(wrapper.emitted('select')).toEqual([['export']])
  })
})
