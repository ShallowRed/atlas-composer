import type { DetachedWindowAPI } from 'happy-dom'
import type { AtlasId } from '@/types/branded'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { openCompositeWithContours, openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useUIStore } from '@/stores/ui'
import MapView from '../MapView.vue'

const STUBS = ['DisplayOptionsSection', 'MapRenderer', 'CompositionLossDialog', 'TerritorySetManager', 'ProposalControls', 'PresetSelector', 'GlobalProjectionControls', 'TerritoryParameterControls', 'ProjectionDropdown']
const ZoneDrawingMap = defineComponent({ name: 'ZoneDrawingMap', setup: (_, { slots }) => () => h('div', slots.corner?.()) })

async function mountView(stubOverrides: Record<string, boolean> = {}) {
  i18n.global.locale.value = 'en'
  vi.spyOn(useCompositionStore(), 'startMapView').mockResolvedValue(true)
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: MapView }, { path: '/about', component: defineComponent({ render: () => null }) }] })
  await router.push('/')
  const wrapper = mount(MapView, { global: { plugins: [i18n, router], stubs: { ...Object.fromEntries(STUBS.map(name => [name, true])), ...stubOverrides, ZoneDrawingMap } }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const DEFAULT_VIEWPORT = { width: window.innerWidth, height: window.innerHeight }
const setViewport = (viewport: typeof DEFAULT_VIEWPORT) => (window as unknown as { happyDOM: DetachedWindowAPI }).happyDOM.setViewport(viewport)

type View = Awaited<ReturnType<typeof mountView>>

const currentStep = (wrapper: View) => wrapper.get('nav [aria-current="step"]').text()
const shows = (wrapper: View, name: string) => wrapper.findComponent({ name }).exists()

// Unmounting the view closes the settings of a territory
enableAutoUnmount(afterEach)

describe('steps of the editor', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    setViewport(DEFAULT_VIEWPORT)
  })

  it('shows the world at the step Zones, and the same map of the composite with the display options at the steps Composition and Export', async () => {
    await openFreeWorldWithCartographer()
    const wrapper = await mountView()

    expect(currentStep(wrapper)).toContain('Zones')
    expect(shows(wrapper, 'ZoneDrawingMap')).toBe(true)
    expect(shows(wrapper, 'MapRenderer')).toBe(false)
    expect(shows(wrapper, 'DisplayOptionsSection')).toBe(false)
    expect(shows(wrapper, 'CompositionLossDialog')).toBe(true)
    expect(wrapper.get('details').text()).toContain(i18n.global.t('zones.borders.notes.de-facto'))

    expect(shows(wrapper, 'BorderRuleChoice')).toBe(true)

    await wrapper.findAll('nav button')[2]!.trigger('click')
    expect(currentStep(wrapper)).toContain('Composition')
    expect(shows(wrapper, 'ZoneDrawingMap')).toBe(false)
    expect(shows(wrapper, 'DisplayOptionsSection')).toBe(true)
    expect(shows(wrapper, 'CompositionLossDialog')).toBe(true)
    const map = wrapper.findComponent({ name: 'MapRenderer' }).element

    await wrapper.findAll('nav button')[3]!.trigger('click')
    expect(currentStep(wrapper)).toContain('Export')
    expect(wrapper.findComponent({ name: 'MapRenderer' }).element).toBe(map)
    expect(shows(wrapper, 'DisplayOptionsSection')).toBe(true)
    expect(shows(wrapper, 'CompositionLossDialog')).toBe(true)
  })

  it('opens an atlas on Composition, with the map of the composite and the display options', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()

    expect(currentStep(wrapper)).toContain('Composition')
    expect(shows(wrapper, 'MapRenderer')).toBe(true)
    expect(shows(wrapper, 'DisplayOptionsSection')).toBe(true)

    await wrapper.findAll('nav button')[1]!.trigger('click')
    expect(shows(wrapper, 'BorderRuleChoice')).toBe(false)
    expect(wrapper.get('details').text()).toContain(i18n.global.t('zones.borders.summary'))
  })

  it.each([
    { screen: 'a phone in portrait', viewport: { width: 390, height: 664 }, places: ['steps', 'map', 'map', 'map'] },
    { screen: 'a phone in landscape', viewport: { width: 750, height: 342 }, places: ['steps', 'steps', 'steps', 'steps'] },
    { screen: 'a computer with a vertical screen', viewport: { width: 1080, height: 1920 }, places: ['steps', 'steps', 'steps', 'steps'] },
  ])('shows the history buttons once at each step on $screen', async ({ viewport, places }) => {
    setViewport(viewport)
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()

    for (const [index, place] of places.entries()) {
      await wrapper.findAll('nav button')[index]!.trigger('click')
      const controls = wrapper.findAllComponents({ name: 'HistoryControls' })
      expect(controls.map(({ element }) => element.closest('.main-content-wrapper') ? 'map' : 'steps')).toEqual([place])
    }
  })

  it('makes the map of the composite inert during an opening, and leaves the map of the zones, the steps and the display options active', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()
    const isInert = (name: string) => wrapper.findComponent({ name }).element.closest('[inert]') !== null
    expect(isInert('MapRenderer')).toBe(false)

    useCompositionStore().isInitializing = true
    await flushPromises()
    expect(isInert('MapRenderer')).toBe(true)
    expect(isInert('DisplayOptionsSection')).toBe(false)
    expect(wrapper.get('nav').element.closest('[inert]')).toBeNull()

    await wrapper.findAll('nav button')[1]!.trigger('click')
    expect(isInert('ZoneDrawingMap')).toBe(false)
  })

  it('gives the focus to the title of the panel of Zones when the last zone leaves from its settings', async () => {
    await openFreeWorldWithCartographer()
    const zone = useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const wrapper = await mountView()
    expect(currentStep(wrapper)).toContain('Composition')

    await wrapper.get(`button[data-territory="${zone}"]`).trigger('click')
    const remove = wrapper.findAll('button').find(button => button.text().includes('Remove the zone'))!
    ;(remove.element as HTMLButtonElement).focus()
    await remove.trigger('click')
    await flushPromises()

    expect(currentStep(wrapper)).toContain('Zones')
    expect(document.activeElement).toBe(wrapper.get('h2').element)
    expect(wrapper.get('h2').text()).toBe('Zones')
  })

  it('shows the step Atlas alone, without map nor panel, and keeps the dialog of the loss', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()

    await wrapper.findAll('nav button')[0]!.trigger('click')

    expect(currentStep(wrapper)).toContain('Atlas')
    expect(shows(wrapper, 'AtlasStep')).toBe(true)
    expect(shows(wrapper, 'MapRenderer')).toBe(false)
    expect(shows(wrapper, 'ZoneDrawingMap')).toBe(false)
    expect(shows(wrapper, 'EditorPanel')).toBe(false)
    expect(shows(wrapper, 'CompositionLossDialog')).toBe(true)
  })

  it('leaves the step Atlas for the step of the work, and gives the focus to the title of its panel', async () => {
    await openFreeWorldWithCartographer()
    // The application shows its loading for a minimum time before it is ready
    await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
    const wrapper = await mountView()
    await wrapper.findAll('nav button')[0]!.trigger('click')

    const leave = wrapper.findAll('button').find(button => button.text().includes('Continue'))!
    ;(leave.element as HTMLButtonElement).focus()
    await leave.trigger('click')
    await flushPromises()

    expect(currentStep(wrapper)).toContain('Zones')
    expect(shows(wrapper, 'AtlasStep')).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('h2').element)
    expect(wrapper.get('h2').text()).toBe('Zones')
  })

  it('renders a top-level heading and sets MapRenderer editable to false on Export', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()

    expect(wrapper.find('h1').exists()).toBe(true)
    expect(wrapper.findComponent({ name: 'MapRenderer' }).attributes('editable')).toBe('true')

    await wrapper.findAll('nav button')[3]!.trigger('click')
    expect(wrapper.findComponent({ name: 'MapRenderer' }).attributes('editable')).toBe('false')
  })

  it('moves from Zones to Composition through the Zones footer Continue button and focuses the panel heading', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()
    await wrapper.findAll('nav button')[1]!.trigger('click')
    expect(currentStep(wrapper)).toContain('Zones')

    const continueButton = wrapper.findAll('button').find(button => button.text().includes('Continue'))!
    ;(continueButton.element as HTMLButtonElement).focus()
    await continueButton.trigger('click')
    await flushPromises()

    expect(currentStep(wrapper)).toContain('Composition')
    expect(document.activeElement).toBe(wrapper.get('h2').element)
    expect(wrapper.get('h2').text()).toBe('Composition')
  })

  it('cites the sources of the basemap and of the outlines that the map shows', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView({ DisplayOptionsSection: false })
    const uiStore = useUIStore()
    const summary = () => wrapper.get('details summary').text()

    uiStore.$patch({ basemap: 'imagery', showOutlines: true })
    await nextTick()
    expect(summary()).toBe('EOxCloudless by EOX, ©\u00A0OpenStreetMap, Natural Earth, USGS')

    uiStore.showOutlines = false
    await nextTick()
    expect(summary()).toBe('EOxCloudless by EOX')

    // Without a basemap, the outlines always show
    uiStore.basemap = 'none'
    await nextTick()
    expect(summary()).toBe('©\u00A0OpenStreetMap, Natural Earth, USGS')
  })

  it('pairs basemap attribution with the compact layers trigger below lg and keeps inline toggles on desktop', async () => {
    setViewport({ width: 1440, height: 900 })
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView({ DisplayOptionsSection: false })

    expect(wrapper.find('button[aria-haspopup="true"]').exists()).toBe(false)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(6)
    expect(wrapper.find('details summary').exists()).toBe(true)

    setViewport({ width: 390, height: 844 })
    await flushPromises()
    const trigger = wrapper.get('button[aria-haspopup="true"]')
    const attribution = wrapper.get('details summary')
    expect(attribution.find('span.truncate').exists()).toBe(true)
    expect(attribution.element.closest('details')?.parentElement).toBe(trigger.element.parentElement?.parentElement)
    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
  })
})
