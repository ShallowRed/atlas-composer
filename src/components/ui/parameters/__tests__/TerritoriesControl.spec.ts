import type { AtlasId, ProjectionId, TerritoryCode } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours, openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { parallelsForBand } from '@/core/parameters'
import { WORLD_BOX } from '@/core/zones'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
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
})
