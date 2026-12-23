import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useSliderState } from '@/composables/useSliderState'
import { parameterRegistry } from '@/core/parameters'
import i18n from '@/i18n'
import ParameterTrack from '../ParameterTrack.vue'

const [scaleMultiplier] = parameterRegistry.getAxisControls('scaleMultiplier', 'CONIC')!

function mountTrack(modelValue: number) {
  return mount(ParameterTrack, { props: { control: scaleMultiplier!, modelValue }, global: { plugins: [i18n] } })
}

describe('parameter track', () => {
  it('places the neutral ratio in the middle of a logarithmic track', () => {
    expect(mountTrack(1).find('input').element.value).toBe('500')
  })

  it('snaps to the detent near the neutral ratio', async () => {
    const wrapper = mountTrack(2)
    await wrapper.find('input').setValue('508')
    expect(wrapper.emitted('update:modelValue')).toEqual([[1]])
  })

  it('keeps a value outside the track until a gesture on it', () => {
    const wrapper = mountTrack(30)
    expect(wrapper.find('input').element.value).toBe('1000')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('stays out of the accessibility tree, where the field takes the input', () => {
    expect(mountTrack(1).find('input').attributes('aria-hidden')).toBe('true')
  })

  it('labels its ticks with the symbol of the axis', () => {
    expect(mountTrack(1).findAll('span').map(span => span.text())).toEqual(['0.1×', '1×', '10×'])
  })

  it('ignores non-primary pointer presses and releases slider state on unmount', async () => {
    const { isSliderActive } = useSliderState()
    const wrapper = mountTrack(1)
    const range = wrapper.find('input')
    range.element.setPointerCapture = () => {}

    await range.trigger('pointerdown', { button: 2, pointerId: 1 })
    expect(isSliderActive.value).toBe(false)

    await range.trigger('pointerdown', { button: 0, pointerId: 1 })
    expect(isSliderActive.value).toBe(true)

    wrapper.unmount()
    expect(isSliderActive.value).toBe(false)
  })
})
