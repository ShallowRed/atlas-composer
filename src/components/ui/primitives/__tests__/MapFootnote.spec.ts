import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MapFootnote from '../MapFootnote.vue'

function mountOpen(isOverMap: boolean) {
  vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: isOverMap, addEventListener: () => {}, removeEventListener: () => {} }))
  const wrapper = mount(MapFootnote, { props: { summary: 'Sources' }, slots: { default: 'Natural Earth' }, attachTo: document.body })
  const details = wrapper.get('details').element
  details.open = true
  return { wrapper, details }
}

describe('map footnote', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it.each([
    ['closes on a click elsewhere when its text is over the map', true],
    ['stays open on a click elsewhere when its text pushes down what follows it', false],
  ])('%s', async (_, isOverMap) => {
    const { details } = mountOpen(isOverMap)
    // onClickOutside listens from the next task
    await new Promise(resolve => setTimeout(resolve))

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }))

    expect(details.open).toBe(!isOverMap)
  })

  it('closes on Escape and gives the focus back to its line', async () => {
    const { wrapper, details } = mountOpen(false)

    await wrapper.get('details').trigger('keydown', { key: 'Escape' })

    expect(details.open).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('summary').element)
  })
})
