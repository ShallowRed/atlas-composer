import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import ZoneBoundsForm from '../ZoneBoundsForm.vue'

function mountForm(disabled = false) {
  i18n.global.locale.value = 'en'
  return mount(ZoneBoundsForm, { props: { disabled }, global: { plugins: [i18n] }, attachTo: document.body })
}

async function fill(wrapper: ReturnType<typeof mountForm>, [west, south, east, north]: number[]) {
  const inputs = wrapper.findAll('input')
  for (const [index, value] of [west, south, east, north].entries()) {
    await inputs[index]!.setValue(value)
  }
}

describe('zoneBoundsForm', () => {
  it('reaches the four fields and the button with the tab key, in their order', () => {
    const wrapper = mountForm()
    const focusable = wrapper.findAll('input, button')

    expect(focusable.map(element => element.element.tagName)).toEqual(['INPUT', 'INPUT', 'INPUT', 'INPUT', 'BUTTON'])
    expect(focusable.every(element => element.attributes('tabindex') === undefined)).toBe(true)
  })

  it('adds a valid box, normalized', async () => {
    const wrapper = mountForm()
    await fill(wrapper, [5.004, 43.5, 16, 48.5])
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('add')).toEqual([[[[5, 43.5], [16, 48.5]]]])
  })

  it('keeps the button inactive when the west reaches the east, when the box is too small, and while disabled', async () => {
    const wrapper = mountForm()
    const button = () => wrapper.find('button').element as HTMLButtonElement

    await fill(wrapper, [16, 43.5, 5, 48.5])
    expect(button().disabled).toBe(true)
    await fill(wrapper, [5, 43.5, 5.1, 48.5])
    expect(button().disabled).toBe(true)
    await fill(wrapper, [5, 43.5, 16, 48.5])
    expect(button().disabled).toBe(false)
    await wrapper.setProps({ disabled: true })
    expect(button().disabled).toBe(true)
  })
})
