import type { DetachedWindowAPI } from 'happy-dom'
import { mount } from '@vue/test-utils'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import SidebarLayout from '../SidebarLayout.vue'

const DEFAULT_VIEWPORT = { width: window.innerWidth, height: window.innerHeight }
const setViewport = (viewport: typeof DEFAULT_VIEWPORT) => (window as unknown as { happyDOM: DetachedWindowAPI }).happyDOM.setViewport(viewport)

function mountSidebar(width: number) {
  setViewport({ width, height: 800 })
  return mount(SidebarLayout, { props: { label: 'Atlases', current: 'France · Map' }, slots: { nav: '<a href="#map">Map</a>' } })
}

afterEach(() => setViewport(DEFAULT_VIEWPORT))

it('stands beside the page from lg', () => {
  const wrapper = mountSidebar(1024)
  expect(wrapper.find('button').exists()).toBe(false)
  expect(wrapper.get('nav').attributes('popover')).toBeUndefined()
})

it('opens below lg from a button that names the place of the reader, and closes on the choice of a link', async () => {
  const hidePopover = vi.spyOn(HTMLElement.prototype, 'hidePopover')
  onTestFinished(() => hidePopover.mockRestore())
  const wrapper = mountSidebar(1023)

  const button = wrapper.get('button')
  expect(button.text()).toBe('France · Map')
  expect(wrapper.get(`#${button.attributes('popovertarget')}`).attributes('popover')).toBe('auto')

  await wrapper.get('nav').trigger('click')
  expect(hidePopover).not.toHaveBeenCalled()
  await wrapper.get('nav a').trigger('click')
  expect(hidePopover).toHaveBeenCalledOnce()
})
