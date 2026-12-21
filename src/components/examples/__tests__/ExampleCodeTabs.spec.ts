import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ExampleCodeTabs from '@/components/examples/ExampleCodeTabs.vue'
import i18n from '@/i18n'

function mountTabs() {
  return mount(ExampleCodeTabs, { global: { plugins: [i18n] } })
}

describe('exampleCodeTabs', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('switches snippets when clicking a tab or pressing arrow keys', async () => {
    const wrapper = mountTabs()
    const tabs = wrapper.findAll('[role="tab"]')

    expect(tabs).toHaveLength(4)
    expect(wrapper.find('pre').text()).toContain('geoPath')

    await tabs.at(2)?.trigger('click')
    expect(tabs.at(2)?.attributes('aria-selected')).toBe('true')
    expect(wrapper.find('pre').text()).toContain('describeComposite')

    await tabs.at(2)?.trigger('keydown', { key: 'ArrowRight' })
    expect(tabs.at(3)?.attributes('aria-selected')).toBe('true')
    expect(wrapper.find('pre').text()).toContain('npx @atlas-composer/cli')
  })

  it('copies the active snippet to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    const wrapper = mountTabs()
    await wrapper.findAll('[role="tab"]').at(1)?.trigger('click')
    await wrapper.find('button.btn').trigger('click')

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Plot.plot'))
    expect(wrapper.find('button.btn').classes()).toContain('btn-success')
  })

  it('shows an error state when clipboard write fails', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('navigator', { clipboard: { writeText } })

    const wrapper = mountTabs()
    await wrapper.find('button.btn').trigger('click')

    expect(wrapper.find('button.btn').classes()).toContain('btn-error')
  })
})
