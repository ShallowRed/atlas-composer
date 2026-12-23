import type { ProjectionFamilyType } from '@/core/projections/types'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAtlasFromConfigs } from '@/__tests__/test-utils'
import i18n from '@/i18n'
import { useParameterStore } from '@/stores/parameters'
import TerritoryParameterControls from '../TerritoryParameterControls.vue'

const CODE = 'FR-MET' as TerritoryCode

function mountControls(projectionFamily: ProjectionFamilyType) {
  return mount(TerritoryParameterControls, {
    props: {
      territoryCode: CODE,
      projectionFamily,
    },
    global: { plugins: [i18n] },
  })
}

describe('territoryParameterControls', () => {
  beforeAll(async () => {
    await loadAtlasFromConfigs('france' as AtlasId)
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
  })

  afterAll(() => {
    vi.unstubAllGlobals()
  })

  it('renders the no-parameters alert message in the Alert slot when no parameters are relevant', () => {
    const wrapper = mountControls('MISCELLANEOUS')
    const alert = wrapper.find('.alert.alert-info')

    expect(alert.exists()).toBe(true)
    expect(alert.attributes('title')).toBeUndefined()
    expect(alert.text()).toContain(i18n.global.t('territory.parameters.noRelevantParameters'))
    expect(alert.text()).toContain('MISCELLANEOUS')
  })

  it('gives the parameter group tablist a full-width layout and accessible label', () => {
    const wrapper = mountControls('CONIC')
    const tablist = wrapper.find('[role="tablist"]')

    expect(tablist.classes()).toContain('w-full')
    expect(tablist.classes()).toContain('flex-nowrap')
    expect(tablist.attributes('aria-label')).toBe(i18n.global.t('territory.parameters.groupsLabel'))
    expect(tablist.findAll('[role="tab"]').every(tab => tab.classes().includes('flex-1') && tab.classes().includes('whitespace-nowrap'))).toBe(true)
  })

  it('renders rotation axes in a 2-column grid with a distinct Roll label for gamma', async () => {
    const parameterStore = useParameterStore()
    parameterStore.setTerritoryParameters(CODE, { projectionId: 'conic-conformal', rotate: [-3, -46, 0] })

    const wrapper = mountControls('CONIC')
    await wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'Projection')!.trigger('click')

    const gammaInput = wrapper.find(`input[aria-label="${i18n.global.t('projectionParams.rotateRoll')}"]`)
    expect(gammaInput.exists()).toBe(true)
    expect(wrapper.find('.grid-cols-3').exists()).toBe(false)
  })

  it('clamps clip extent edits to keep at least 1 px between opposite edges', async () => {
    const parameterStore = useParameterStore()
    parameterStore.setTerritoryParameters(CODE, { pixelClipExtent: [-100, -80, 100, 80] })

    const wrapper = mountControls('CONIC')
    const leftInput = wrapper.get(`input[aria-label="${i18n.global.t('clipExtent.left')}"]`)
    await leftInput.setValue('100')
    await leftInput.trigger('keydown', { key: 'Enter' })

    const extent = parameterStore.getEffectiveParameters(CODE).pixelClipExtent!
    expect(extent[0]).toBe(99)
    expect(extent[2] - extent[0]).toBeGreaterThanOrEqual(1)
  })
})
