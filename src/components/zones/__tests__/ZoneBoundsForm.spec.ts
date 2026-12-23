import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import ZoneBoundsForm from '../ZoneBoundsForm.vue'

function mountForm(disabled = false) {
  i18n.global.locale.value = 'en'
  return mount(ZoneBoundsForm, { props: { disabled }, global: { plugins: [i18n] }, attachTo: document.body })
}

async function fill(wrapper: ReturnType<typeof mountForm>, [west, east, south, north]: number[]) {
  const inputs = wrapper.findAll('input')
  for (const [index, value] of [west, east, south, north].entries()) {
    await inputs[index]?.setValue(value)
  }
}

describe('zoneBoundsForm', () => {
  it('orders the four fields as longitude pairs then latitude pairs, reachable with Tab in order', () => {
    const wrapper = mountForm()
    const focusable = wrapper.findAll('input, button')
    const labels = wrapper.findAll('label span').map(label => label.text())
    const ranges = wrapper.findAll('input').map(input => [input.attributes('min'), input.attributes('max')])

    expect(labels).toEqual(['West (°)', 'East (°)', 'South (°)', 'North (°)'])
    expect(ranges).toEqual([['-180', '180'], ['-180', '180'], ['-90', '90'], ['-90', '90']])
    expect(focusable.map(element => element.element.tagName)).toEqual(['INPUT', 'INPUT', 'INPUT', 'INPUT', 'BUTTON'])
    expect(focusable.every(element => element.attributes('tabindex') === undefined)).toBe(true)
  })

  it('adds a valid box, normalized, and resets its fields', async () => {
    const wrapper = mountForm()
    await fill(wrapper, [5.004, 16, 43.5, 48.5])
    await wrapper.find('form').trigger('submit')

    expect(wrapper.emitted('add')).toEqual([[[[5, 43.5], [16, 48.5]]]])
    expect(wrapper.findAll('input').map(input => (input.element as HTMLInputElement).value)).toEqual(['', '', '', ''])
    expect((wrapper.find('button').element as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps the button inactive when a field is cleared instead of coercing empty input to 0', async () => {
    const wrapper = mountForm()
    const button = () => wrapper.find('button').element as HTMLButtonElement

    await fill(wrapper, [-5, 10, 41, 51])
    expect(button().disabled).toBe(false)

    await wrapper.findAll('input')[0]?.setValue('')
    expect(button().disabled).toBe(true)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('keeps the button inactive and explains why when the west reaches the east, when the box is too small, and while disabled', async () => {
    const wrapper = mountForm()
    const button = () => wrapper.find('button').element as HTMLButtonElement

    await fill(wrapper, [16, 5, 43.5, 48.5])
    expect(button().disabled).toBe(true)
    expect(wrapper.get('[role="alert"]').text()).toContain('West longitude must be less than east')

    await fill(wrapper, [5, 5.1, 43.5, 48.5])
    expect(button().disabled).toBe(true)
    expect(wrapper.get('[role="alert"]').text()).toContain('0.2°')

    await fill(wrapper, [5, 16, 43.5, 48.5])
    expect(button().disabled).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    await wrapper.setProps({ disabled: true })
    expect(button().disabled).toBe(true)
  })
})
