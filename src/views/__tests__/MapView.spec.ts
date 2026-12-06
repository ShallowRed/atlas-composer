import type { AtlasId } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { openCompositeWithContours, openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useViewStore } from '@/stores/view'
import MapView from '../MapView.vue'

const STUBS = ['AtlasConfigSection', 'DisplayOptionsSection', 'ShareButton', 'MapRenderer', 'SplitView', 'UnifiedView', 'ZoneDrawingMap', 'ZoneBoundsForm', 'CompositeCustomControls', 'ProposalControls', 'TerritorySelectionSection', 'UnifiedControls', 'SplitControls', 'BuiltInCompositeControls', 'CompositionLossDialog']

async function mountView() {
  i18n.global.locale.value = 'en'
  vi.spyOn(useCompositionStore(), 'startMapView').mockResolvedValue()
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: MapView }, { path: '/about', component: defineComponent({ render: () => null }) }] })
  await router.push('/')
  const wrapper = mount(MapView, { global: { plugins: [i18n, router], stubs: Object.fromEntries(STUBS.map(name => [name, true])) }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const selectedTab = (wrapper: Awaited<ReturnType<typeof mountView>>) => wrapper.find('[role="tab"][aria-selected="true"]').text()

describe('tabs of the map', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('opens the empty free world on Zones, which shows the drawing of a zone', async () => {
    await openFreeWorldWithCartographer()
    const wrapper = await mountView()

    expect(wrapper.findAll('[role="tab"]').map(tab => tab.text())).toEqual(['Zones', 'Composition'])
    expect(selectedTab(wrapper)).toBe('Zones')
    expect(wrapper.findComponent({ name: 'ZoneDrawingMap' }).exists()).toBe(true)
  })

  it('opens an atlas on Composition and keeps Zones after a tracing', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()
    expect(selectedTab(wrapper)).toBe('Composition')

    await wrapper.findAll('[role="tab"]')[0]!.trigger('click')
    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    await flushPromises()
    expect(selectedTab(wrapper)).toBe('Zones')
  })

  it('goes back to Zones when the free world empties, and opens an atlas on Composition from the empty free world', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const wrapper = await mountView()
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    expect(selectedTab(wrapper)).toBe('Composition')

    await useCompositionStore().openFreeWorld()
    await flushPromises()
    expect(selectedTab(wrapper)).toBe('Zones')

    await useCompositionStore().selectAtlas('japan' as AtlasId)
    useViewStore().viewMode = 'composite-custom'
    await flushPromises()
    expect(selectedTab(wrapper)).toBe('Composition')
  })

  it('disables the form of the bounds while an atlas initializes', async () => {
    await openFreeWorldWithCartographer()
    const wrapper = await mountView()
    useCompositionStore().isInitializing = true
    await flushPromises()

    expect(wrapper.findComponent({ name: 'ZoneBoundsForm' }).props('disabled')).toBe(true)
  })

  it('changes the tab with the arrows, and shows no tab outside the custom composite', async () => {
    await openCompositeWithContours('france' as AtlasId)
    const wrapper = await mountView()

    await wrapper.find('[role="tab"][aria-selected="true"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(selectedTab(wrapper)).toBe('Zones')

    useViewStore().viewMode = 'split'
    await flushPromises()
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
  })
})
