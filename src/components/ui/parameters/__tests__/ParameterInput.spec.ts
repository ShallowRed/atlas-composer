import type { AxisControl } from '@/core/parameters'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { parameterRegistry } from '@/core/parameters'
import i18n from '@/i18n'
import ParameterInput from '../ParameterInput.vue'

function mountInput(control: AxisControl, extra: { canReset?: boolean } = {}) {
  return mount(ParameterInput, { props: { label: 'Value', control, modelValue: 1, ...extra }, global: { plugins: [i18n] } })
}

describe('parameter input', () => {
  it('adds a track to the field when the metric has one', () => {
    const [scaleMultiplier] = parameterRegistry.getAxisControls('scaleMultiplier', 'CONIC')!
    expect(mountInput(scaleMultiplier!).find('input[type="range"]').exists()).toBe(true)
  })

  it('shows the field alone for a length of the canvas', () => {
    const [offset] = parameterRegistry.getAxisControls('translateOffset', 'CONIC')!
    const wrapper = mountInput(offset!)
    expect(wrapper.find('input[type="range"]').exists()).toBe(false)
    expect(wrapper.find('[role="spinbutton"]').exists()).toBe(true)
  })

  it('passes a value of the track on', async () => {
    const [scaleMultiplier] = parameterRegistry.getAxisControls('scaleMultiplier', 'CONIC')!
    const wrapper = mountInput(scaleMultiplier!)
    await wrapper.find('input[type="range"]').setValue('750')
    expect(wrapper.emitted('update:modelValue')).toEqual([[4.47]])
  })

  it('links its visible label to the spinbutton input', () => {
    const [scaleMultiplier] = parameterRegistry.getAxisControls('scaleMultiplier', 'CONIC')!
    const wrapper = mountInput(scaleMultiplier!)
    const label = wrapper.find('label[for]')
    const input = wrapper.find('[role="spinbutton"]')
    expect(label.exists()).toBe(true)
    expect(label.attributes('for')).toBe(input.attributes('id'))
  })

  it('renders a reset button only when canReset is true and emits reset on click', async () => {
    i18n.global.locale.value = 'en'
    const scaleMultiplier = parameterRegistry.getAxisControls('scaleMultiplier', 'CONIC')?.[0]
    if (!scaleMultiplier) {
      throw new Error('Missing scaleMultiplier control')
    }
    const unmodified = mountInput(scaleMultiplier)
    expect(unmodified.find('button').exists()).toBe(false)

    const modified = mountInput(scaleMultiplier, { canReset: true })
    const button = modified.get('button')
    expect(button.attributes('aria-label')).toBe('Reset Value')
    expect(button.attributes('title')).toBe('Reset Value')

    await button.trigger('click')
    expect(modified.emitted('reset')).toEqual([[]])
  })
})
