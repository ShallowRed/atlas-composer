import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import PanelSection from '../PanelSection.vue'

describe('panel section', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows its title with an action, and gives the focus to its title', () => {
    const wrapper = mount(PanelSection, {
      props: { title: 'Canvas', description: 'In pixels' },
      slots: { action: '<button type="button">Reset</button>', default: '<p>Width</p>' },
      attachTo: document.body,
    })

    expect(wrapper.get('h3').text()).toBe('Canvas')
    expect(wrapper.get('h3 + button').text()).toBe('Reset')
    expect(wrapper.get('p').text()).toBe('In pixels')
    expect(wrapper.text()).toContain('Width')

    wrapper.vm.focusTitle()
    expect(document.activeElement).toBe(wrapper.get('h3').element)
  })
})
