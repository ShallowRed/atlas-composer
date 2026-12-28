import type { DetachedWindowAPI } from 'happy-dom'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import AppHeader from '@/components/ui/layout/AppHeader.vue'
import i18n from '@/i18n'
import router from '@/router'

const DEFAULT_VIEWPORT = { width: window.innerWidth, height: window.innerHeight }
const setViewport = (viewport: typeof DEFAULT_VIEWPORT) => (window as unknown as { happyDOM: DetachedWindowAPI }).happyDOM.setViewport(viewport)

function mountHeader() {
  return mount(AppHeader, { global: { plugins: [i18n, router], stubs: { LanguageSelector: true } } })
}

enableAutoUnmount(afterEach)

describe('appHeader', () => {
  beforeEach(async () => {
    i18n.global.locale.value = 'en'
    await router.push('/about')
  })

  afterEach(() => setViewport(DEFAULT_VIEWPORT))

  it.each([{ width: 1280, height: 800 }, { width: 390, height: 844 }])('links to each page that the routes put in the navigation at $width px, the current page without a link', async (viewport) => {
    setViewport(viewport)
    const wrapper = mountHeader()

    const links = wrapper.findAll('nav a[href^="/"]').map(link => [link.attributes('href'), link.text()])
    expect(links).toEqual([['/', 'Editor'], ['/atlas', 'Atlases'], ['/examples', 'Examples']])
    expect(wrapper.find('nav span[aria-current="page"]').text()).toBe('About')
    expect(wrapper.findAllComponents({ name: 'LanguageSelector' })).toHaveLength(1)

    await router.push('/atlas/france')
    expect(wrapper.findAll('nav a[aria-current]').map(link => link.attributes('href'))).toEqual(['/atlas'])
  })

  it('shows the pages in line from md', async () => {
    const hidePopover = vi.spyOn(HTMLElement.prototype, 'hidePopover')
    onTestFinished(() => hidePopover.mockRestore())
    setViewport({ width: 768, height: 800 })
    const wrapper = mountHeader()

    expect(wrapper.find('button[popovertarget]').exists()).toBe(false)
    expect(wrapper.get('nav ul').attributes('popover')).toBeUndefined()
    await wrapper.get('nav ul a').trigger('click')
    expect(hidePopover).not.toHaveBeenCalled()
  })

  it('opens the pages from a named button below md, and closes them on the choice of a page', async () => {
    const hidePopover = vi.spyOn(HTMLElement.prototype, 'hidePopover')
    onTestFinished(() => hidePopover.mockRestore())
    setViewport({ width: 767, height: 800 })
    const wrapper = mountHeader()

    const button = wrapper.get('button[popovertarget]')
    expect(button.attributes('aria-label')).toBe('Menu')
    const menu = wrapper.get(`#${button.attributes('popovertarget')}`)
    expect(menu.attributes('popover')).toBe('auto')

    await menu.get('a[href="/examples"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/examples')
    expect(hidePopover).toHaveBeenCalledOnce()
  })
})
