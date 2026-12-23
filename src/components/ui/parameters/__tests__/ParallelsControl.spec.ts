import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NumberField from '@/components/ui/parameters/NumberField.vue'
import { parallelsForBand, parameterRegistry } from '@/core/parameters'
import i18n from '@/i18n'
import ParallelsControl from '../ParallelsControl.vue'

const controls = parameterRegistry.getAxisControls('parallels', 'CONIC')!

function mountControl(modelValue: [number, number], band: [number, number] | null = [41, 51], extra: { canReset?: boolean } = {}) {
  i18n.global.locale.value = 'en'
  return mount(ParallelsControl, { props: { modelValue, controls, band, ...extra }, global: { plugins: [i18n] } })
}

describe('parallelsControl', () => {
  it('says that opposite parallels draw a cylindrical projection in a warning alert', () => {
    const cylindrical = mountControl([-30, 30])
    expect(cylindrical.find('.alert.alert-warning').text()).toContain('d3 draws a cylindrical projection')
    expect(mountControl([30, 45]).find('.alert.alert-warning').exists()).toBe(false)
  })

  it('changes one parallel and keeps the other', async () => {
    const wrapper = mountControl([30, 45])
    wrapper.findAllComponents(NumberField)[1]!.vm.$emit('update:modelValue', 50)

    expect(wrapper.emitted('update:modelValue')).toEqual([[[30, 50]]])
  })

  it('gives the rule of one sixth when the band is known and disables it when already matched', () => {
    const enabled = mountControl([30, 45])
    const button = enabled.find('button')
    expect(button.text()).toContain('At one sixth of the band')
    expect(button.attributes('disabled')).toBeUndefined()

    const matched = mountControl(parallelsForBand([41, 51]))
    expect(matched.find('button').attributes('disabled')).toBeDefined()

    expect(mountControl([30, 45], null).find('button').exists()).toBe(false)
  })

  it('shows a reset icon button only when canReset is true and emits reset on click', async () => {
    expect(mountControl([30, 45], [41, 51]).find('button[aria-label="Reset Standard parallels"]').exists()).toBe(false)

    const wrapper = mountControl([30, 45], [41, 51], { canReset: true })
    const resetButton = wrapper.get('button[aria-label="Reset Standard parallels"]')
    expect(resetButton.attributes('title')).toBe('Reset Standard parallels')

    await resetButton.trigger('click')
    expect(wrapper.emitted('reset')).toEqual([[]])
  })
})
