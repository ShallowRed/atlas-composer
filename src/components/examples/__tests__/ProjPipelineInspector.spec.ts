import type { PresetPreviewSource } from '@/stores/examples'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import CompositePreview from '@/components/examples/CompositePreview.vue'
import ProjPipelineInspector from '@/components/examples/ProjPipelineInspector.vue'
import { ok } from '@/core/types/result'
import i18n from '@/i18n'
import { renderCompositePreview } from '@/services/rendering/composite-preview'
import { useExamplesStore } from '@/stores/examples'

const COMPOSITE_SOURCES = readCompositeSources()

function previewSource(presetId: string): PresetPreviewSource {
  const source = COMPOSITE_SOURCES.find(candidate => candidate.presetId === presetId)!
  const config = presetId === 'france-inhabited-equal' ? withEmptyFrame(source.config) : source.config
  return {
    config,
    territories: readAtlasContours(source.atlasId),
    territoryNames: new Map(config.territories.map(territory => [territory.code, territory.name])),
  }
}

describe('projPipelineInspector', () => {
  it('keeps the place of its map, of its settings and of its commands while the preset loads, out of reach', async () => {
    setActivePinia(createPinia())
    let finish = () => {}
    vi.spyOn(useExamplesStore(), 'loadPresetPreview').mockImplementation(async (presetId) => {
      await new Promise<void>(resolve => finish = resolve)
      return ok(previewSource(presetId))
    })
    const wrapper = mount(ProjPipelineInspector, { global: { plugins: [i18n] } })
    await nextTick()

    const territory = () => wrapper.findAll('button[aria-expanded]')[1]!.attributes('disabled')
    const commands = () => wrapper.get('[role=tablist]').element.closest('[inert]')
    const lines = () => wrapper.get('pre').element.textContent!.split('\n').length
    const reserved = lines()
    expect(wrapper.get('[style*="--map-ratio"]').attributes('style')).toContain('760 / 500')
    expect(territory()).toBeDefined()
    expect(commands()).not.toBeNull()

    finish()
    await flushPromises()
    expect(territory()).toBeUndefined()
    expect(commands()).toBeNull()
    expect(lines()).toBe(reserved)
  })

  it('filters out the wildcard world atlas, cycles shared frames via click and keyboard, shows emptyClipCodes and switches command tabs', async () => {
    setActivePinia(createPinia())
    const store = useExamplesStore()
    vi.spyOn(store, 'loadPresetPreview').mockImplementation(async presetId => ok(previewSource(presetId)))

    const wrapper = mount(ProjPipelineInspector, { global: { plugins: [i18n] } })
    await flushPromises()

    // Preset dropdown excludes wildcard world and lists France presets
    const dropdownButtons = wrapper.findAll('button[aria-expanded]')
    await dropdownButtons[0]!.trigger('click')
    const optionTexts = wrapper.findAll('[role="option"]').map(option => option.text())
    expect(optionTexts.some(text => text.includes('World') || text.includes('Monde'))).toBe(false)

    const inhabitedOption = wrapper.findAll('[role="option"]').find(option => option.text().includes('Inhabited territories, one scale'))!
    await inhabitedOption.trigger('click')
    await flushPromises()

    expect(wrapper.find('svg').attributes('role')).toBe('group')
    expect(wrapper.find('.sample-marker').exists()).toBe(true)
    expect(wrapper.text()).toContain('FR-TF')

    const chosenTerritory = () => wrapper.findAll('button[aria-expanded]')[1]!.text()

    // Click and keyboard navigation on the shared FR-MF / FR-BL frame cycle between both territories
    const sharedFrame = wrapper.findAll('svg g[role="button"]').find(group => group.attributes('aria-label')?.includes('Saint-Martin'))!
    await sharedFrame.trigger('click')
    expect(chosenTerritory()).toContain('FR-MF')

    await sharedFrame.trigger('keydown', { key: 'Enter' })
    expect(chosenTerritory()).toContain('FR-BL')

    await sharedFrame.trigger('keydown', { key: ' ' })
    expect(chosenTerritory()).toContain('FR-MF')

    // Territory dropdown reaches FR-BL directly and ogr2ogr tab displays the axis-swapped pipeline
    await wrapper.findAll('button[aria-expanded]')[1]!.trigger('click')
    const blOption = wrapper.findAll('[role="option"]').find(option => option.text().includes('FR-BL'))!
    await blOption.trigger('click')
    expect(chosenTerritory()).toContain('FR-BL')

    const ogrTab = wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'ogr2ogr')!
    await ogrTab.trigger('click')
    expect(wrapper.find('pre').text()).toContain('ogr2ogr -s_srs EPSG:4326 -ct')
    expect(wrapper.find('pre').text()).toContain('+step +proj=axisswap +order=2,1')
  })
})

describe('compositePreview borders', () => {
  it('draws the borders after the background of every frame, the hovered one then the selected one last', async () => {
    const source = previewSource('france-departments-equal')
    const scene = renderCompositePreview(source.config, source.territories, new Map(), new Map())
    const wrapper = mount(CompositePreview, {
      attachTo: document.body,
      props: { scene, label: 'France preview', selectedCodes: ['FR-GP'], selectableCodes: new Set(scene.frames.flatMap(({ codes }) => codes)) },
    })
    const rects = () => wrapper.findAll('svg > g > rect.frame-bg, svg > rect.map-frame').map(rect => rect.classes().join(' '))
    const { length } = scene.frames

    expect(rects().slice(0, length)).toEqual(Array.from({ length }).fill('frame-bg'))
    await wrapper.find('g[role="button"]').trigger('pointerenter')
    expect(rects().slice(-3)).toEqual(['map-frame', 'map-frame is-hovered', 'map-frame is-selected'])

    const [first] = wrapper.findAll<SVGGElement>('g[role="button"]')
    first!.element.focus()
    await nextTick()
    expect(rects().at(-1)).toBe('map-frame is-focused')
    first!.element.blur()
    await nextTick()
    expect(rects().at(-1)).toBe('map-frame is-selected')
    wrapper.unmount()
  })
})

describe('compositePreview non-interactive mode', () => {
  it('keeps role="img" and omits interactive frame buttons when selectableCodes is not passed', () => {
    const source = previewSource('france-departments-equal')
    const scene = renderCompositePreview(source.config, source.territories, new Map(), new Map())
    const wrapper = mount(CompositePreview, {
      props: { scene, label: 'France preview' },
    })

    expect(wrapper.find('svg').attributes('role')).toBe('img')
    expect(wrapper.findAll('g[role="button"]')).toHaveLength(0)
    expect(wrapper.find('.sample-marker').exists()).toBe(false)
  })
})
