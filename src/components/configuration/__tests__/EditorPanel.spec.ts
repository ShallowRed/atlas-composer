import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours, openFreeWorldWithCartographer, startEditor } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import CompositeExportDialog from '@/components/ui/export/CompositeExportDialog.vue'
import GlobalProjectionControls from '@/components/ui/parameters/GlobalProjectionControls.vue'
import TerritoriesControl from '@/components/ui/parameters/TerritoriesControl.vue'
import TerritorySetManager from '@/components/ui/parameters/TerritorySetManager.vue'
import ShareButton from '@/components/ui/settings/ShareButton.vue'
import ZoneBoundsForm from '@/components/zones/ZoneBoundsForm.vue'
import ZoneList from '@/components/zones/ZoneList.vue'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { err, ok } from '@/core/types/result'
import i18n from '@/i18n'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'
import EditorPanel from '../EditorPanel.vue'
import ProposalControls from '../ProposalControls.vue'

const FRANCE = 'france' as AtlasId
const JAPAN = 'japan' as AtlasId
const GUADELOUPE = 'FR-GP' as TerritoryCode
const MAIN = 'JP-MAIN' as TerritoryCode
const RYUKYU = 'JP-RYU' as TerritoryCode

// The selection of a territory is a state of the module, which each case leaves empty
let clearSelection = () => {}

function mountPanel(step: 'zones' | 'composition' | 'export') {
  i18n.global.locale.value = 'en'
  const selection = withSetup(useSelectedTerritory)
  clearSelection = selection.clearSelection
  const wrapper = mount(EditorPanel, {
    props: { step },
    global: { plugins: [i18n], stubs: { TerritoryParameterControls: true, ProjectionDropdown: true, CompositeExportDialog: true } },
    attachTo: document.body,
  })
  return { wrapper, selection }
}

describe('editor panel', () => {
  afterEach(() => {
    clearSelection()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('shows the territories to include outside the free world only, with the list of the zones and the form of the bounds', async () => {
    await openCompositeWithContours(FRANCE)
    const { wrapper } = mountPanel('zones')

    expect(wrapper.get('h2').text()).toBe('Zones')
    expect(wrapper.findComponent(TerritorySetManager).exists()).toBe(true)
    expect(wrapper.findComponent(ZoneList).exists()).toBe(true)
    expect(wrapper.findComponent(ZoneBoundsForm).exists()).toBe(true)
    wrapper.unmount()

    await openFreeWorldWithCartographer()
    const freeWorld = mountPanel('zones').wrapper

    expect(freeWorld.findComponent(TerritorySetManager).exists()).toBe(false)
    expect(freeWorld.findComponent(ZoneBoundsForm).exists()).toBe(true)
  })

  it('shows a Continue button in the Zones footer only, disabled when empty or not editable', async () => {
    await openCompositeWithContours(FRANCE)
    const { wrapper } = mountPanel('zones')
    const continueButton = () => wrapper.findAll('button').find(button => button.text().includes('Continue'))

    expect(continueButton()?.attributes('disabled')).toBeUndefined()
    await continueButton()!.trigger('click')
    expect(wrapper.emitted('continue')).toEqual([[]])

    useCompositionStore().isInitializing = true
    await nextTick()
    expect(continueButton()?.attributes('disabled')).toBeDefined()

    useCompositionStore().isInitializing = false
    await wrapper.setProps({ step: 'composition' })
    expect(continueButton()).toBeUndefined()

    await wrapper.setProps({ step: 'export' })
    expect(continueButton()).toBeUndefined()
    wrapper.unmount()

    await openFreeWorldWithCartographer()
    await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
    const emptyWorld = mountPanel('zones').wrapper
    const emptyContinue = emptyWorld.findAll('button').find(button => button.text().includes('Continue'))!
    expect(emptyContinue.attributes('disabled')).toBeDefined()

    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    await nextTick()
    expect(emptyContinue.attributes('disabled')).toBeUndefined()
  })

  it('disables the form of the bounds while an atlas initializes', async () => {
    await openFreeWorldWithCartographer()
    const { wrapper } = mountPanel('zones')
    useCompositionStore().isInitializing = true
    await nextTick()

    expect(wrapper.findComponent(ZoneBoundsForm).props('disabled')).toBe(true)
  })

  it('makes the settings inert during an opening, and active after it', async () => {
    await startEditor()
    let endLoad = () => {}
    const loadAllAtlasData = vi.mocked(useGeoDataStore().loadAllAtlasData).mockImplementation(() => new Promise((resolve) => {
      endLoad = () => resolve(ok(undefined))
    }))
    const opening = useCompositionStore().startMapView()
    const { wrapper } = mountPanel('composition')
    const isInert = () => wrapper.findComponent(GlobalProjectionControls).element.closest('[inert]') !== null
    expect(isInert()).toBe(true)
    expect(wrapper.find('fieldset[inert][disabled]').exists()).toBe(false)

    // The state of the preset is in the stores before the end of the opening
    await vi.waitFor(() => expect(loadAllAtlasData).toHaveBeenCalled())
    await nextTick()
    expect(useViewStore().activeTerritoryCodes.size).toBeGreaterThan(0)
    expect(isInert()).toBe(true)

    endLoad()
    await opening
    await nextTick()
    expect(isInert()).toBe(false)
  })

  it.each(['zones', 'composition', 'export'] as const)('keeps the settings of the step %s inert and disabled after a failed opening, until a successful one', async (step) => {
    await startEditor()
    vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValueOnce(err({ code: 'PRESET_UNKNOWN', presetId: 'none' }))
    await useCompositionStore().startMapView()
    const { wrapper } = mountPanel(step)

    expect(wrapper.find('fieldset[inert][disabled]').exists()).toBe(true)
    expect(wrapper.get('h2').element.closest('[inert]')).toBeNull()

    const opening = useCompositionStore().selectAtlas(JAPAN)
    await nextTick()
    expect(wrapper.find('fieldset[inert]').attributes('disabled')).toBeUndefined()

    await opening
    await nextTick()
    expect(wrapper.find('[inert]').exists()).toBe(false)
    expect(wrapper.find('fieldset').attributes('disabled')).toBeUndefined()
  })

  it('shows the options of a proposal, and hides the proposal and the canvas while a territory is selected', async () => {
    await openCompositeWithContours(JAPAN)
    useCompositionStore().startProposal([MAIN, RYUKYU], { arrangement: 'insets-right', scaleMode: 'readable' })
    const { wrapper, selection } = mountPanel('composition')

    expect(wrapper.get('h2').text()).toBe('Composition')
    expect(wrapper.findComponent(ProposalControls).text()).toContain('Arrangement')
    expect(wrapper.findComponent(GlobalProjectionControls).isVisible()).toBe(true)

    selection.selectTerritory(RYUKYU)
    await nextTick()

    expect(wrapper.findComponent(ProposalControls).exists()).toBe(false)
    expect(wrapper.findComponent(GlobalProjectionControls).isVisible()).toBe(false)
    expect(wrapper.findComponent(TerritoriesControl).exists()).toBe(true)
  })

  it('shows the empty state of the free world without list', async () => {
    await openFreeWorldWithCartographer()
    // The application shows its loading for a minimum time before it is ready
    await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
    const { wrapper } = mountPanel('composition')

    expect(wrapper.text()).toContain('Trace a zone on the world to start the composition.')
    expect(wrapper.findComponent(TerritoriesControl).exists()).toBe(false)
  })

  it('empties the selection when the step Composition closes', async () => {
    await openCompositeWithContours(FRANCE)
    const { wrapper, selection } = mountPanel('composition')
    selection.selectTerritory(GUADELOUPE)
    await nextTick()
    expect(selection.hasSelectedTerritory.value).toBe(true)

    await wrapper.setProps({ step: 'export' })

    expect(selection.hasSelectedTerritory.value).toBe(false)
  })

  it('offers the file, the outlines, the image and the link at the step Export', async () => {
    await openCompositeWithContours(FRANCE)
    const { wrapper } = mountPanel('export')

    expect(wrapper.get('h2').text()).toBe('Export')
    expect(wrapper.findAll('h3').map(heading => heading.text())).toEqual(['File', 'Outlines', 'Image', 'Link'])
    expect(wrapper.findComponent(ShareButton).exists()).toBe(true)

    await wrapper.findAll('button').find(button => button.text() === 'Export')!.trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(CompositeExportDialog).props('modelValue')).toBe(true)
  })

  it('shows a visible warning in Export Link when the composition holds traced zones', async () => {
    await openFreeWorldWithCartographer()
    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const { wrapper } = mountPanel('export')

    expect(wrapper.get('[role="alert"]').text()).toContain('The link does not hold the traced zones.')
  })
})
