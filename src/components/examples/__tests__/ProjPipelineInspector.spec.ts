import type { PresetPreviewSource } from '@/stores/examples'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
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

    // Click and keyboard navigation on the shared FR-MF / FR-BL frame cycle between both territories
    const sharedFrame = wrapper.findAll('svg g[role="button"]').find(group => group.attributes('aria-label')?.includes('Saint-Martin'))!
    await sharedFrame.trigger('click')
    expect(wrapper.text()).toContain('(FR-MF)')

    await sharedFrame.trigger('keydown', { key: 'Enter' })
    expect(wrapper.text()).toContain('(FR-BL)')

    await sharedFrame.trigger('keydown', { key: ' ' })
    expect(wrapper.text()).toContain('(FR-MF)')

    // Territory dropdown reaches FR-BL directly and ogr2ogr tab displays the axis-swapped pipeline
    await wrapper.findAll('button[aria-expanded]')[1]!.trigger('click')
    const blOption = wrapper.findAll('[role="option"]').find(option => option.text().includes('FR-BL'))!
    await blOption.trigger('click')
    expect(wrapper.text()).toContain('(FR-BL)')

    const ogrTab = wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'ogr2ogr')!
    await ogrTab.trigger('click')
    expect(wrapper.find('pre').text()).toContain('ogr2ogr -s_srs EPSG:4326 -ct')
    expect(wrapper.find('pre').text()).toContain('+step +proj=axisswap +order=2,1')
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
