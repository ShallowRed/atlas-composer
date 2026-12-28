import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { useActiveSection } from '../useActiveSection'

const IDS = ['first', 'second', 'last']

// Three sections of 1000 px in a window of 800 px, scrolled by hand: happy-dom has no layout
function mountSections(hash = '') {
  window.location.hash = hash
  let scrolled = 0
  vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000)
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800)
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrolled)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return { top: IDS.indexOf(this.id) * 1000 - scrolled } as DOMRect
  })
  vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: HTMLElement) {
    scrolled = IDS.indexOf(this.id) * 1000
  })
  const wrapper = mount(defineComponent({
    setup: () => ({ active: useActiveSection(IDS), ids: IDS }),
    template: '<section v-for="id in ids" :id="id" :key="id" />',
  }), { attachTo: document.body })
  return {
    active: () => wrapper.vm.active,
    scrollTo: (top: number) => {
      scrolled = top
      window.dispatchEvent(new Event('scroll'))
    },
  }
}

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.restoreAllMocks()
  window.location.hash = ''
})

it('follows the section being read, down to the last one at the end of the page', () => {
  const { active, scrollTo } = mountSections()
  expect(active()).toBe('first')

  scrollTo(800)
  expect(active()).toBe('second')
  scrollTo(700)
  expect(active()).toBe('first')
  // The end of the page comes before the last section reaches the reading line
  scrollTo(2200)
  expect(active()).toBe('last')
})

it('opens on the section that the address asks for', () => {
  expect(mountSections('#second').active()).toBe('second')
  expect(mountSections('#unknown').active()).toBe('first')
})
