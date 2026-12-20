import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import NumberField from '@/components/ui/parameters/NumberField.vue'
import { parameterRegistry } from '@/core/parameters'
import i18n from '@/i18n'
import ParallelsControl from '../ParallelsControl.vue'

const controls = parameterRegistry.getAxisControls('parallels', 'CONIC')!

function mountControl(modelValue: [number, number], band: [number, number] | null = [41, 51]) {
  i18n.global.locale.value = 'en'
  return mount(ParallelsControl, { props: { modelValue, controls, band }, global: { plugins: [i18n] } })
}

describe('parallelsControl', () => {
  it('says that opposite parallels draw a cylindrical projection', () => {
    expect(mountControl([-30, 30]).text()).toContain('d3 draws a cylindrical projection')
    expect(mountControl([30, 45]).text()).not.toContain('d3 draws a cylindrical projection')
  })

  it('changes one parallel and keeps the other', async () => {
    const wrapper = mountControl([30, 45])
    wrapper.findAllComponents(NumberField)[1]!.vm.$emit('update:modelValue', 50)

    expect(wrapper.emitted('update:modelValue')).toEqual([[[30, 50]]])
  })

  it('gives the rule of one sixth when the band is known', () => {
    expect(mountControl([30, 45]).text()).toContain('At one sixth of the band')
    expect(mountControl([30, 45], null).text()).not.toContain('At one sixth of the band')
  })
})
