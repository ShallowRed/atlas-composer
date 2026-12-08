import type { AtlasId } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import i18n from '@/i18n'
import { useAtlasStore } from '@/stores/atlas'
import StepNav from '../StepNav.vue'

function mountNav() {
  i18n.global.locale.value = 'en'
  return mount(StepNav, { props: { step: 'composition' }, global: { plugins: [i18n] } })
}

const hints = (wrapper: ReturnType<typeof mountNav>) => wrapper.findAll('nav ol li button').map(button => button.findAll(':scope > span')[1]!.text())

describe('step nav', () => {
  it('marks the current step, and gives each step a button that the tab key reaches', async () => {
    await startApplication('france' as AtlasId)
    const wrapper = mountNav()
    const buttons = wrapper.findAll('nav ol li button')

    expect(buttons.map(button => button.find('span').text())).toEqual(['Atlas', '1 · Zones', '2 · Composition', 'Export'])
    expect(buttons.map(button => button.attributes('aria-current'))).toEqual([undefined, undefined, 'step', undefined])
    expect(buttons.every(button => button.attributes('type') === 'button' && button.attributes('tabindex') === undefined)).toBe(true)

    await buttons[3]!.trigger('click')
    await buttons[0]!.trigger('click')
    expect(wrapper.emitted('select')).toEqual([['export'], ['atlas']])
  })

  it('names the open atlas under the step Atlas, or the free world', async () => {
    await startApplication('france' as AtlasId)
    const wrapper = mountNav()
    expect(hints(wrapper)[0]).toContain('France')

    useAtlasStore().selectedAtlasId = FREE_WORLD_ATLAS_ID
    await wrapper.vm.$nextTick()
    expect(hints(wrapper)[0]).toBe('Free world')
  })
})
