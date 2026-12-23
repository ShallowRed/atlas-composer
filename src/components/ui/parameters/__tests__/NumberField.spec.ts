import type { AxisControl } from '@/core/parameters'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSliderState } from '@/composables/useSliderState'
import { parameterRegistry } from '@/core/parameters'
import i18n from '@/i18n'
import NumberField from '../NumberField.vue'

const [longitude, latitude] = parameterRegistry.getAxisControls('rotate', 'CONIC')!
const [scaleMultiplier] = parameterRegistry.getAxisControls('scaleMultiplier', 'CONIC')!

function mountField(control: AxisControl, modelValue: number, extra: { limits?: { min?: number, max?: number }, prefix?: string, scrub?: boolean } = {}) {
  return mount(NumberField, { props: { label: 'Value', control, modelValue, ...extra }, global: { plugins: [i18n] } })
}

function emitted(wrapper: ReturnType<typeof mountField>): number[] {
  return (wrapper.emitted('update:modelValue') ?? []).map(([value]) => value as number)
}

describe('number field', () => {
  afterEach(() => {
    i18n.global.locale.value = 'en'
  })

  it('shows the stored value with every decimal of its writing', () => {
    expect((mountField(latitude!, -46.235).find('input').element as HTMLInputElement).value).toBe('-46.235')
  })

  it('writes the decimal separator of the interface language', () => {
    i18n.global.locale.value = 'fr'
    expect((mountField(latitude!, -46.2).find('input').element as HTMLInputElement).value).toBe('-46,2')
  })

  it('exposes aria-valuetext with its unit symbol', () => {
    expect(mountField(latitude!, -46.2).find('input').attributes('aria-valuetext')).toBe('-46.2 °')
  })

  it('reads a typed value and wraps a longitude', async () => {
    const wrapper = mountField(longitude!, 0)
    const input = wrapper.find('input')
    await input.setValue('190')
    await input.trigger('keydown', { key: 'Enter' })
    expect(emitted(wrapper)).toEqual([-170])
  })

  it('skips emitting when the committed value is unchanged', async () => {
    const wrapper = mountField(latitude!, 10)
    const input = wrapper.find('input')
    await input.setValue('10')
    await input.trigger('keydown', { key: 'Enter' })
    expect(emitted(wrapper)).toEqual([])
  })

  it('rounds a typed value to the writing, never to the step', async () => {
    const wrapper = mountField(scaleMultiplier!, 1)
    const input = wrapper.find('input')
    await input.setValue('1.23456')
    await input.trigger('blur')
    expect(emitted(wrapper)).toEqual([1.23])
  })

  it('keeps the value when the text is not a number', async () => {
    const wrapper = mountField(latitude!, 10)
    const input = wrapper.find('input')
    await input.setValue('abc')
    await input.trigger('blur')
    expect(emitted(wrapper)).toEqual([])
    expect((input.element as HTMLInputElement).value).toBe('10')
  })

  it('keeps the undo shortcut for the browser while a typed value is not committed', async () => {
    const wrapper = mountField(latitude!, 10)
    const input = wrapper.find('input')
    const onKeydown = vi.fn()
    wrapper.element.addEventListener('keydown', onKeydown)

    await input.setValue('12')
    await input.trigger('keydown', { key: 'z', ctrlKey: true })
    expect(onKeydown).not.toHaveBeenCalled()

    await input.trigger('blur')
    await input.trigger('keydown', { key: 'z', ctrlKey: true })
    expect(onKeydown).toHaveBeenCalledTimes(1)
  })

  it('steps with the arrows, by ten with Shift or PageUp/PageDown', async () => {
    const wrapper = mountField(latitude!, 10)
    await wrapper.find('input').trigger('keydown', { key: 'ArrowUp' })
    await wrapper.find('input').trigger('keydown', { key: 'ArrowDown', shiftKey: true })
    await wrapper.find('input').trigger('keydown', { key: 'PageUp' })
    await wrapper.find('input').trigger('keydown', { key: 'PageDown' })
    expect(emitted(wrapper)).toEqual([10.1, 9, 11, 9])
  })

  it('stops at the limit that the facing axis sets', async () => {
    const wrapper = mountField(latitude!, 59.95, { limits: { max: 60 } })
    await wrapper.find('input').trigger('keydown', { key: 'ArrowUp' })
    expect(emitted(wrapper)).toEqual([60])
  })

  it('gives the typed text up with Escape', async () => {
    const wrapper = mountField(latitude!, 10)
    const input = wrapper.find('input')
    await input.setValue('20')
    await input.trigger('keydown', { key: 'Escape' })
    await input.trigger('blur')
    expect(emitted(wrapper)).toEqual([])
  })

  it('ignores non-primary clicks on the scrub prefix and clears stale draft on scrub', async () => {
    const { isSliderActive } = useSliderState()
    const wrapper = mountField(latitude!, 10, { prefix: 'φ', scrub: true })
    const prefix = wrapper.find('span.cursor-ew-resize')
    const input = wrapper.find('input')
    let captured = false
    prefix.element.setPointerCapture = () => {
      captured = true
    }
    prefix.element.hasPointerCapture = () => captured
    prefix.element.releasePointerCapture = () => {
      captured = false
    }

    await prefix.trigger('pointerdown', { button: 2, clientX: 100, pointerId: 1 })
    expect(isSliderActive.value).toBe(false)

    await input.setValue('99')
    await prefix.trigger('pointerdown', { button: 0, clientX: 100, pointerId: 1 })
    expect(isSliderActive.value).toBe(true)
    expect((input.element as HTMLInputElement).value).toBe('10')

    // Zero-step move does not emit a no-op update
    await prefix.trigger('pointermove', { clientX: 100, pointerId: 1 })
    expect(emitted(wrapper)).toEqual([])

    await prefix.trigger('pointermove', { clientX: 104, pointerId: 1 })
    expect(emitted(wrapper)).toEqual([10.2])

    // Unmounting mid-scrub cleans up slider state
    wrapper.unmount()
    expect(isSliderActive.value).toBe(false)
  })

  it('adds a localized modifier tooltip on scrubbable prefixes only', () => {
    const control = parameterRegistry.getAxisControls('rotate', 'CONIC')?.[1]
    if (!control) {
      throw new Error('Missing latitude control')
    }
    const scrubbable = mountField(control, 10, { prefix: 'φ', scrub: true })
    expect(scrubbable.find('span.cursor-ew-resize').attributes('title')).toBe('Drag to adjust · Shift ×10 · Alt ×0.1')

    i18n.global.locale.value = 'fr'
    const scrubbableFr = mountField(control, 10, { prefix: 'φ', scrub: true })
    expect(scrubbableFr.find('span.cursor-ew-resize').attributes('title')).toBe('Glisser pour ajuster · Maj ×10 · Alt ×0,1')

    const nonScrubbable = mountField(control, 10, { prefix: 'φ', scrub: false })
    expect(nonScrubbable.find('span').attributes('title')).toBeUndefined()
  })
})
