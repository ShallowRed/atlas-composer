import type { AtlasId, ProjectionId, TerritoryCode } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours, openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { parallelsForBand } from '@/core/parameters'
import { WORLD_BOX } from '@/core/zones'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import TerritoriesControl from '../TerritoriesControl.vue'

const FRANCE = 'france' as AtlasId
const MARTINIQUE = 'FR-MQ' as TerritoryCode

async function mountList() {
  i18n.global.locale.value = 'en'
  await startApplication(FRANCE)
  await useCompositionStore().initializeAtlas()
  return mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
}

async function openMartinique(wrapper: Awaited<ReturnType<typeof mountList>>) {
  await wrapper.find(`button[data-territory="${MARTINIQUE}"]`).trigger('click')
  await nextTick()
}

describe('territoriesControl', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('opens the settings of a territory and focuses the back button', async () => {
    const wrapper = await mountList()

    await openMartinique(wrapper)

    expect(wrapper.find('h3').text()).toContain('Martinique')
    expect(wrapper.find('button[data-territory]').exists()).toBe(false)
    expect(document.activeElement?.textContent).toContain('Territories')
    wrapper.unmount()
  })

  it('goes back to the list and focuses the row of the territory', async () => {
    const wrapper = await mountList()
    await openMartinique(wrapper)

    await wrapper.find('button.btn-ghost').trigger('click')
    await nextTick()

    expect(wrapper.find(`button[data-territory="${MARTINIQUE}"]`).exists()).toBe(true)
    expect((document.activeElement as HTMLElement | null)?.dataset.territory).toBe(MARTINIQUE)
    wrapper.unmount()
  })

  it('shows the list when the open territory leaves the composition', async () => {
    const wrapper = await mountList()
    await openMartinique(wrapper)

    const viewStore = useViewStore()
    viewStore.setActiveTerritories([...viewStore.activeTerritoryCodes].filter(code => code !== MARTINIQUE))
    await nextTick()

    expect(wrapper.find('button[data-territory]').exists()).toBe(true)
    viewStore.setActiveTerritories([...viewStore.activeTerritoryCodes, MARTINIQUE])
    await nextTick()
    expect(wrapper.find('button[data-territory]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the reason of the proposed projection of a territory while the territory keeps it', async () => {
    i18n.global.locale.value = 'en'
    await openCompositeWithContours('japan' as AtlasId)
    const ryukyu = 'JP-RYU' as TerritoryCode
    useCompositionStore().startProposal(['JP-MAIN' as TerritoryCode, ryukyu], { arrangement: 'insets-right', scaleMode: 'readable' })
    const wrapper = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.find(`button[data-territory="${ryukyu}"]`).trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('Proposed for a territory')

    useParameterStore().setTerritoryProjection(ryukyu, 'azimuthal-equal-area' as ProjectionId)
    await nextTick()

    expect(wrapper.text()).not.toContain('Proposed for a territory')
    wrapper.unmount()
  })

  it('renames and removes a traced zone from its settings, and gives the band of its box to a conic', async () => {
    i18n.global.locale.value = 'en'
    await openCompositeWithContours(FRANCE)
    const zone = useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    useParameterStore().setTerritoryParameter(zone, 'projectionId', 'conic-conformal' as ProjectionId)
    const wrapper = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.find(`button[data-territory="${zone}"]`).trigger('click')
    await nextTick()

    const rule = wrapper.findAll('button').find(button => button.text() === i18n.global.t('projectionParams.parallelsRule'))!
    await rule.trigger('click')
    expect(useParameterStore().getTerritoryParameters(zone).parallels).toEqual(parallelsForBand([43.5, 48.5]))
    // The main map keeps the band of the box traced for it
    useCompositionEntriesStore().setEntries(useCompositionEntriesStore().entries.map(entry => entry.code === zone ? { ...entry, bounds: WORLD_BOX, traced: [[5, 40], [16, 50]] } : entry))
    await nextTick()
    await rule.trigger('click')
    expect(useParameterStore().getTerritoryParameters(zone).parallels).toEqual(parallelsForBand([40, 50]))
    const name = wrapper.find('input[type="text"]')
    ;(name.element as HTMLInputElement).value = 'Temporary'
    await name.trigger('input')
    await name.trigger('keydown', { key: 'Escape' })
    expect((name.element as HTMLInputElement).value).toBe('Zone 1')
    expect(useCompositionEntriesStore().entries.find(entry => entry.code === zone)?.name).toEqual({ en: 'Zone 1', fr: 'Zone 1' })

    await name.setValue('  ')
    await name.trigger('change')
    expect((name.element as HTMLInputElement).value).toBe('Zone 1')
    await name.setValue('Alps')
    await name.trigger('change')
    expect(useCompositionEntriesStore().entries.find(entry => entry.code === zone)?.name).toBe('Alps')

    await wrapper.findAll('button').find(button => button.text().includes('Remove the zone'))!.trigger('click')
    await nextTick()
    expect(useCompositionEntriesStore().hasEntry(zone)).toBe(false)
    expect(wrapper.find(`button[data-territory="${zone}"]`).exists()).toBe(false)
    expect((document.activeElement as HTMLElement | null)?.dataset.territory).toBeDefined()
    wrapper.unmount()
  })

  it('shows the rotation of a transverse mercator centered at 0° of longitude, and not that of a mercator', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const zone = useCompositionStore().addZone([[-3, 40], [3, 56]])
    expect(useParameterStore().getTerritoryParameters(zone)).toMatchObject({ projectionId: 'transverse-mercator', rotate: [0, 0, 0] })
    const wrapper = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.find(`button[data-territory="${zone}"]`).trigger('click')
    await nextTick()

    expect(wrapper.text()).toContain('Rotation')

    useParameterStore().changeTerritoryProjection(zone, 'mercator' as ProjectionId)
    await nextTick()

    expect(wrapper.text()).not.toContain('Rotation')
    wrapper.unmount()
  })

  it('gives the focus to the heading of the list when the last zone of the free world leaves', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const zone = useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const wrapper = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
    await wrapper.find(`button[data-territory="${zone}"]`).trigger('click')
    await nextTick()

    await wrapper.findAll('button').find(button => button.text().includes('Remove the zone'))!.trigger('click')
    await nextTick()

    expect(document.activeElement).toBe(wrapper.find('h3').element)
    wrapper.unmount()
  })

  it('cycles through territories with previous and next buttons and hides navigation for a single territory', async () => {
    const wrapper = await mountList()
    const total = wrapper.findAll('button[data-territory]').length
    expect(total).toBeGreaterThan(2)

    await wrapper.findAll('button[data-territory]')[0]!.trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain(`1 / ${total}`)

    const previousButton = () => wrapper.get(`button[aria-label="${i18n.global.t('territory.previous')}"]`)
    const nextButton = () => wrapper.get(`button[aria-label="${i18n.global.t('territory.next')}"]`)

    await previousButton().trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain(`${total} / ${total}`)

    await nextButton().trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain(`1 / ${total}`)

    await nextButton().trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain(`2 / ${total}`)
    wrapper.unmount()

    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    const singleZone = useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const single = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
    await single.find(`button[data-territory="${singleZone}"]`).trigger('click')
    await nextTick()

    expect(single.find(`button[aria-label="${i18n.global.t('territory.previous')}"]`).exists()).toBe(false)
    expect(single.find(`button[aria-label="${i18n.global.t('territory.next')}"]`).exists()).toBe(false)
    single.unmount()
  })

  it('shows a modified indicator only for territories that differ from the reference', async () => {
    const wrapper = await mountList()
    const guadeloupe = 'FR-GP' as TerritoryCode
    const modifiedLabel = i18n.global.t('territory.modified')

    expect(wrapper.get(`button[data-territory="${MARTINIQUE}"]`).text()).not.toContain(modifiedLabel)
    expect(wrapper.get(`button[data-territory="${guadeloupe}"]`).text()).not.toContain(modifiedLabel)

    useParameterStore().setTerritoryParameter(MARTINIQUE, 'scaleMultiplier', 2.5)
    await nextTick()

    const martiniqueRow = wrapper.get(`button[data-territory="${MARTINIQUE}"]`)
    expect(martiniqueRow.find('.bg-primary.rounded-full').exists()).toBe(true)
    expect(martiniqueRow.find('.sr-only').text()).toBe(modifiedLabel)
    expect(wrapper.get(`button[data-territory="${guadeloupe}"]`).find('.bg-primary.rounded-full').exists()).toBe(false)

    useCompositionStore().resetTerritoryToDefaults(MARTINIQUE)
    await nextTick()
    expect(wrapper.get(`button[data-territory="${MARTINIQUE}"]`).find('.bg-primary.rounded-full').exists()).toBe(false)
    wrapper.unmount()
  })

  it('synchronizes hover state between list rows and the UI store', async () => {
    const wrapper = await mountList()
    const uiStore = useUIStore()
    const row = wrapper.get(`button[data-territory="${MARTINIQUE}"]`)

    await row.trigger('pointerenter')
    expect(uiStore.hoveredTerritoryCode).toBe(MARTINIQUE)
    expect(row.classes()).toContain('bg-base-content/10')

    await row.trigger('pointerleave')
    expect(uiStore.hoveredTerritoryCode).toBeNull()

    await row.trigger('focus')
    expect(uiStore.hoveredTerritoryCode).toBe(MARTINIQUE)

    await row.trigger('blur')
    expect(uiStore.hoveredTerritoryCode).toBeNull()

    await row.trigger('pointerenter')
    await row.trigger('click')
    await nextTick()
    expect(uiStore.hoveredTerritoryCode).toBeNull()

    wrapper.unmount()
  })

  it('starts and stops the tracing of an inset, and selects the name of the traced zone', async () => {
    i18n.global.locale.value = 'en'
    await openCompositeWithContours(FRANCE)
    useAppStore().state = 'ready'
    const wrapper = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })
    const uiStore = useUIStore()
    const button = () => wrapper.findAll('button').find(candidate => candidate.text() === 'Add a zoomed inset')!

    await button().trigger('click')
    expect(uiStore.isTracingInset).toBe(true)
    expect(button().attributes('aria-pressed')).toBe('true')
    await button().trigger('click')
    expect(uiStore.isTracingInset).toBe(false)

    const code = useCompositionStore().addZone([[1.45, 48.12], [3.56, 49.24]])
    uiStore.namedZoneCode = code
    withSetup(useSelectedTerritory).selectTerritory(code)
    await nextTick()
    const input = document.activeElement as HTMLInputElement
    expect(input.value.slice(input.selectionStart!, input.selectionEnd!)).toBe('Zone 1')
    expect(uiStore.namedZoneCode).toBeNull()

    uiStore.startTracingInset()
    wrapper.unmount()
    expect(uiStore.isTracingInset).toBe(false)
  })

  it('offers no inset in the free world', async () => {
    i18n.global.locale.value = 'en'
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone([[1.45, 48.12], [3.56, 49.24]])
    const wrapper = mount(TerritoriesControl, { global: { plugins: [i18n] }, attachTo: document.body })

    expect(wrapper.text()).not.toContain('Add a zoomed inset')
    wrapper.unmount()
  })
})
