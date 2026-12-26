import type { DetachedWindowAPI } from 'happy-dom'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { BASEMAP_SOURCES } from '@/core/basemap'
import i18n from '@/i18n'
import { useAtlasStore } from '@/stores/atlas'
import { useUIStore } from '@/stores/ui'
import { createAtlasId } from '@/types/branded'
import DisplayOptionsSection from '../DisplayOptionsSection.vue'

type HappyDomWindow = Window & { happyDOM?: DetachedWindowAPI }
const DEFAULT_VIEWPORT = { width: window.innerWidth, height: window.innerHeight }

function setViewport(viewport: { width: number, height: number }) {
  ;(window as HappyDomWindow).happyDOM?.setViewport(viewport)
}

function mountSection(options: { attachTo?: HTMLElement, slots?: Record<string, string> } = {}) {
  return mount(DisplayOptionsSection, {
    global: { plugins: [i18n] },
    attachTo: options.attachTo,
    slots: options.slots,
  })
}

enableAutoUnmount(afterEach)

describe('display options section', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAtlasStore().selectedAtlasId = createAtlasId('portugal')
    i18n.global.locale.value = 'fr'
    setViewport({ width: 1440, height: 900 })
  })

  afterEach(() => {
    document.body.innerHTML = ''
    setViewport(DEFAULT_VIEWPORT)
  })

  // scripts/render-basemap-cache.ts reaches the basemap by these radios
  it('offers each basemap as a radio named basemap in a radio group', async () => {
    const wrapper = mountSection()
    const radios = wrapper.findAll('[role="radiogroup"] label input[type="radio"][name="basemap"]')

    expect(radios.map(radio => radio.attributes('value'))).toEqual([...BASEMAP_SOURCES])

    await wrapper.get('input[name="basemap"][value="streets"]').setValue()

    expect(useUIStore().basemap).toBe('streets')
  })

  it('switches the borders, the limits, the labels and the graticule inline on desktop', async () => {
    const uiStore = useUIStore()
    const wrapper = mountSection()
    expect(wrapper.find('button[aria-haspopup="true"]').exists()).toBe(false)

    const toggles = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')
    expect(toggles).toHaveLength(5)
    const [, borders, limits, labels, graticule] = toggles

    expect([borders?.element.checked, limits?.element.checked, labels?.element.checked, graticule?.element.checked]).toEqual([true, true, false, false])

    await borders?.setValue(false)
    await limits?.setValue(false)
    await labels?.setValue(true)
    await graticule?.setValue(true)

    expect([uiStore.showCompositionBorders, uiStore.showMapLimits, uiStore.showFrameLabels, uiStore.showGraticule]).toEqual([false, false, true, true])
  })

  it('switches the outlines over a basemap, and shows them as on without one', async () => {
    const uiStore = useUIStore()
    const wrapper = mountSection()
    const outlines = wrapper.get<HTMLInputElement>('input[type="checkbox"]')
    expect([outlines.element.checked, outlines.element.disabled]).toEqual([true, false])

    await outlines.setValue(false)
    expect(uiStore.showOutlines).toBe(false)

    uiStore.basemap = 'none'
    await nextTick()
    expect([outlines.element.checked, outlines.element.disabled]).toEqual([true, true])
    expect(uiStore.showOutlines).toBe(false)
  })

  it('offers the departments in the atlas that has them, off at first', async () => {
    const wrapper = mountSection()
    const departments = () => wrapper.findAll('label').find(label => label.text() === 'Départements')

    useAtlasStore().selectedAtlasId = createAtlasId('france')
    await nextTick()
    expect(departments()?.get<HTMLInputElement>('input').element.checked).toBe(false)

    useAtlasStore().selectedAtlasId = createAtlasId('portugal')
    await nextTick()
    expect(departments()).toBeUndefined()
  })

  it('renders toggles without unnamed fieldsets at full contrast and compact mobile basemap tabs', () => {
    const wrapper = mountSection()

    expect(wrapper.find('fieldset').exists()).toBe(false)
    expect(wrapper.classes()).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full']))
    expect(wrapper.findAll('[role="radiogroup"] label.tab').every(tab => tab.classes().includes('flex-nowrap') && tab.classes().includes('whitespace-nowrap') && tab.classes().includes('max-sm:px-2'))).toBe(true)

    const toggles = wrapper.findAll('input[type="checkbox"]')
    expect(toggles).toHaveLength(5)
    expect(toggles.every(toggle => toggle.classes().includes('toggle-sm'))).toBe(true)
    expect(toggles.every(toggle => toggle.element.parentElement?.classList.contains('text-base-content'))).toBe(true)
  })

  it('collapses layer toggles into a localized layers popover below lg without duplicating controls', async () => {
    setViewport({ width: 390, height: 844 })
    const wrapper = mountSection()

    expect(wrapper.findAll('[role="radiogroup"] input[type="radio"][name="basemap"]')).toHaveLength(BASEMAP_SOURCES.length)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)

    const trigger = wrapper.get('button[aria-haspopup="true"]')
    expect(trigger.attributes('type')).toBe('button')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    const panelId = trigger.attributes('aria-controls')
    expect(panelId).toBeTruthy()
    expect(trigger.find('i.ri-stack-line').exists()).toBe(true)
    expect(trigger.text()).toContain('Calques')
    expect(trigger.get('.tabular-nums').text()).toBe('3/5')

    i18n.global.locale.value = 'en'
    await nextTick()
    expect(trigger.text()).toContain('Layers')

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    const panel = wrapper.get(`#${panelId}`)
    expect(panel.attributes('role')).toBe('group')
    expect(panel.attributes('aria-label')).toBe('Layers')

    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect(checkboxes).toHaveLength(5)
    expect(panel.findAll('input[type="checkbox"]')).toHaveLength(5)

    const labels = panel.findAll('label span').map(span => span.text())
    expect(new Set(labels).size).toBe(5)

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find(`#${panelId}`).exists()).toBe(false)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
  })

  it('updates the active layer counter dynamically including outlines forced on without a basemap', async () => {
    setViewport({ width: 390, height: 844 })
    const uiStore = useUIStore()
    const wrapper = mountSection()
    const counter = () => wrapper.get('button[aria-haspopup="true"] .tabular-nums').text()

    expect(counter()).toBe('3/5')

    await wrapper.get('button[aria-haspopup="true"]').trigger('click')
    const toggles = () => wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')

    await toggles()[0]?.setValue(false)
    expect(uiStore.showOutlines).toBe(false)
    expect(counter()).toBe('2/5')

    await toggles()[1]?.setValue(false)
    expect(counter()).toBe('1/5')

    await toggles()[3]?.setValue(true)
    expect(counter()).toBe('2/5')

    uiStore.basemap = 'none'
    await nextTick()
    expect(toggles()[0]?.element.checked).toBe(true)
    expect(toggles()[0]?.element.disabled).toBe(true)
    expect(uiStore.showOutlines).toBe(false)
    expect(counter()).toBe('3/5')

    uiStore.basemap = 'relief'
    await nextTick()
    expect(toggles()[0]?.element.checked).toBe(false)
    expect(toggles()[0]?.element.disabled).toBe(false)
    expect(counter()).toBe('2/5')
  })

  it('closes the layers popover on Escape and returns focus to the trigger button', async () => {
    setViewport({ width: 390, height: 844 })
    const wrapper = mountSection({ attachTo: document.body })
    const trigger = wrapper.get<HTMLButtonElement>('button[aria-haspopup="true"]')

    await trigger.trigger('click')
    const firstToggle = wrapper.get<HTMLInputElement>('input[type="checkbox"]')
    firstToggle.element.focus()
    expect(document.activeElement).toBe(firstToggle.element)

    await firstToggle.trigger('keydown', { key: 'Escape' })
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
    expect(document.activeElement).toBe(trigger.element)
  })

  it('keeps the layers popover open when the name of a setting takes the pointer', async () => {
    setViewport({ width: 390, height: 844 })
    // As in App.vue, the main element around the popover can take the focus
    const page = document.createElement('main')
    page.tabIndex = -1
    document.body.appendChild(page)
    const wrapper = mountSection({ attachTo: page })
    const trigger = wrapper.get<HTMLButtonElement>('button[aria-haspopup="true"]')
    trigger.element.focus()
    await trigger.trigger('click')

    // A browser focuses the closest element that takes the focus around the name, before the click
    const focused = wrapper.get('label:has(input[type="checkbox"]) span').element.closest<HTMLElement>('[tabindex]')!
    await trigger.trigger('focusout', { relatedTarget: focused })

    expect(trigger.attributes('aria-expanded')).toBe('true')
  })

  it('closes the layers popover on outside click and stays open when toggling inside', async () => {
    setViewport({ width: 390, height: 844 })
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const wrapper = mountSection({ attachTo: document.body })
    const trigger = wrapper.get('button[aria-haspopup="true"]')

    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')

    const graticuleToggle = wrapper.findAll<HTMLInputElement>('input[type="checkbox"]')[4]
    await graticuleToggle?.setValue(true)
    expect(useUIStore().showGraticule).toBe(true)
    expect(trigger.attributes('aria-expanded')).toBe('true')

    // VueUse onClickOutside resets its click guard on the next macrotask
    await new Promise(resolve => setTimeout(resolve, 0))
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    outside.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await nextTick()

    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
  })

  it('closes the popover and switches to inline toggles without duplication across the lg breakpoint', async () => {
    setViewport({ width: 1440, height: 900 })
    const wrapper = mountSection({ slots: { default: '<span data-test="attribution">OSM</span>' } })

    expect(wrapper.find('button[aria-haspopup="true"]').exists()).toBe(false)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(5)
    expect(wrapper.findAll('[data-test="attribution"]')).toHaveLength(1)

    setViewport({ width: 390, height: 844 })
    await nextTick()
    expect(wrapper.findAll('[data-test="attribution"]')).toHaveLength(1)
    await wrapper.get('button[aria-haspopup="true"]').trigger('click')
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(5)

    setViewport({ width: 1440, height: 900 })
    await nextTick()
    expect(wrapper.find('button[aria-haspopup="true"]').exists()).toBe(false)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(5)
    expect(wrapper.findAll('[data-test="attribution"]')).toHaveLength(1)

    setViewport({ width: 390, height: 844 })
    await nextTick()
    expect(wrapper.get('button[aria-haspopup="true"]').attributes('aria-expanded')).toBe('false')
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
    expect(wrapper.findAll('[data-test="attribution"]')).toHaveLength(1)
  })
})
