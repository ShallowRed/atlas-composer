import type { ProjectionFamilyType } from '@/core/projections/types'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { openAtlasWithCartographer } from '@/__tests__/composite-utils'
import { loadAtlasFromConfigs } from '@/__tests__/test-utils'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useHistoryStore } from '@/stores/history'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { createProjectionId } from '@/types/branded'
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

  it('shows per-parameter reset buttons only when modified and restores each group independently', async () => {
    await openAtlasWithCartographer('france' as AtlasId)
    const parameterStore = useParameterStore()
    const presetDefaults = usePresetDefaultsStore()
    const reference = { ...presetDefaults.presetParameters[CODE] }

    const wrapper = mountControls('CONIC')
    const resetButton = (label: string) => wrapper.find(`button[aria-label="Reset ${label}"]`)

    expect(wrapper.findAll('button .ri-restart-line')).toHaveLength(0)

    parameterStore.setTerritoryParameter(CODE, 'scaleMultiplier', 2)
    parameterStore.setTerritoryParameter(CODE, 'translateOffset', [25, -15])
    parameterStore.setTerritoryParameter(CODE, 'pixelClipExtent', [-200, -180, 200, 180])
    await nextTick()

    expect(resetButton('Scale factor').exists()).toBe(true)
    expect(resetButton('Position').exists()).toBe(true)
    expect(resetButton('Clip frame').exists()).toBe(true)

    await resetButton('Scale factor').trigger('click')
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).scaleMultiplier).toBe(reference.scaleMultiplier)
    expect(resetButton('Scale factor').exists()).toBe(false)
    expect(resetButton('Position').exists()).toBe(true)

    await resetButton('Position').trigger('click')
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).translateOffset).toEqual(reference.translateOffset)
    expect(resetButton('Position').exists()).toBe(false)

    await resetButton('Clip frame').trigger('click')
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).pixelClipExtent).toEqual(reference.pixelClipExtent)
    expect(resetButton('Clip frame').exists()).toBe(false)

    const projectionTab = wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'Projection')
    await projectionTab?.trigger('click')

    const gammaInput = wrapper.get('input[aria-label="Roll"]')
    await gammaInput.setValue('20')
    await gammaInput.trigger('keydown', { key: 'Enter' })
    parameterStore.setTerritoryParameter(CODE, 'parallels', [40, 52])
    await nextTick()

    expect(resetButton('Rotation').exists()).toBe(true)
    expect(resetButton('Center').exists()).toBe(true)
    expect(resetButton('Standard parallels').exists()).toBe(true)

    await resetButton('Rotation').trigger('click')
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).rotate).toEqual(reference.rotate)
    expect(parameterStore.getTerritoryParameters(CODE).center).toEqual(reference.center)
    expect(resetButton('Rotation').exists()).toBe(false)
    expect(resetButton('Center').exists()).toBe(false)

    await resetButton('Standard parallels').trigger('click')
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).parallels).toEqual(reference.parallels)
    expect(resetButton('Standard parallels').exists()).toBe(false)

    const advancedTab = wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'Advanced')
    await advancedTab?.trigger('click')

    parameterStore.setTerritoryParameter(CODE, 'precision', 0.5)
    await nextTick()
    expect(resetButton('Precision').exists()).toBe(true)

    await resetButton('Precision').trigger('click')
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).precision).toBeUndefined()
    expect(resetButton('Precision').exists()).toBe(false)
    expect(useCompositionStore().differsFromReference).toBe(false)
  })

  it('shows and resets clipAngle on azimuthal projections and supports undo/redo', async () => {
    await openAtlasWithCartographer('france' as AtlasId)
    useAppStore().state = 'ready'
    const parameterStore = useParameterStore()
    const compositionStore = useCompositionStore()
    const historyStore = useHistoryStore()

    parameterStore.changeTerritoryProjection(CODE, createProjectionId('azimuthal-equal-area'))
    parameterStore.setTerritoryParameter(CODE, 'clipAngle', 60)
    historyStore.start()

    const wrapper = mountControls('AZIMUTHAL')
    const advancedTab = wrapper.findAll('[role="tab"]').find(tab => tab.text() === 'Advanced')
    await advancedTab?.trigger('click')
    await nextTick()

    const resetClipAngle = wrapper.get('button[aria-label="Reset Clip angle"]')
    await resetClipAngle.trigger('click')
    await nextTick()

    expect(parameterStore.getTerritoryParameters(CODE).clipAngle).toBeUndefined()
    expect(wrapper.find('button[aria-label="Reset Clip angle"]').exists()).toBe(false)

    compositionStore.undo()
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).clipAngle).toBe(60)
    expect(wrapper.find('button[aria-label="Reset Clip angle"]').exists()).toBe(true)

    compositionStore.redo()
    await nextTick()
    expect(parameterStore.getTerritoryParameters(CODE).clipAngle).toBeUndefined()
    expect(wrapper.find('button[aria-label="Reset Clip angle"]').exists()).toBe(false)
  })

  it('renders a discrete fine-pointer shortcut legend when parameters are relevant', () => {
    const wrapper = mountControls('CONIC')
    const hint = wrapper.find('p.hidden')
    expect(hint.exists()).toBe(true)
    expect(hint.classes()).toContain('[@media(hover:hover)]:block')
    expect(hint.text()).toBe(i18n.global.t('territory.parameters.shortcutsHint'))

    const empty = mountControls('MISCELLANEOUS')
    expect(empty.text()).not.toContain(i18n.global.t('territory.parameters.shortcutsHint'))
  })
})
