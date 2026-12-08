import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours, openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import CompositeExportDialog from '@/components/ui/export/CompositeExportDialog.vue'
import ImportControls from '@/components/ui/import/ImportControls.vue'
import GlobalProjectionControls from '@/components/ui/parameters/GlobalProjectionControls.vue'
import TerritoriesControl from '@/components/ui/parameters/TerritoriesControl.vue'
import TerritorySetManager from '@/components/ui/parameters/TerritorySetManager.vue'
import PresetSelector from '@/components/ui/presets/PresetSelector.vue'
import ShareButton from '@/components/ui/settings/ShareButton.vue'
import ZoneBoundsForm from '@/components/zones/ZoneBoundsForm.vue'
import ZoneList from '@/components/zones/ZoneList.vue'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import i18n from '@/i18n'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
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

  it('disables the form of the bounds while an atlas initializes', async () => {
    await openFreeWorldWithCartographer()
    const { wrapper } = mountPanel('zones')
    useCompositionStore().isInitializing = true
    await nextTick()

    expect(wrapper.findComponent(ZoneBoundsForm).props('disabled')).toBe(true)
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

    expect(wrapper.findComponent(ProposalControls).isVisible()).toBe(false)
    expect(wrapper.findComponent(GlobalProjectionControls).isVisible()).toBe(false)
    expect(wrapper.findComponent(TerritoriesControl).exists()).toBe(true)
  })

  it('shows the empty state of the free world without list, hides the preset layouts and keeps the import', async () => {
    await openFreeWorldWithCartographer()
    // The application shows its loading for a minimum time before it is ready
    await vi.waitFor(() => expect(useAppStore().showSkeleton).toBe(false))
    const { wrapper } = mountPanel('composition')

    expect(wrapper.text()).toContain('Trace a zone on the world to start the composition.')
    expect(wrapper.findComponent(TerritoriesControl).exists()).toBe(false)
    expect(wrapper.findComponent(PresetSelector).exists()).toBe(false)
    expect(wrapper.findComponent(ImportControls).exists()).toBe(true)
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

  it('offers the file and the link at the step Export', async () => {
    await openCompositeWithContours(FRANCE)
    const { wrapper } = mountPanel('export')

    expect(wrapper.get('h2').text()).toBe('Export')
    expect(wrapper.findAll('h3').map(heading => heading.text())).toEqual(['File', 'Link'])
    expect(wrapper.findComponent(ShareButton).exists()).toBe(true)

    await wrapper.findAll('button').find(button => button.text() === 'Export')!.trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(CompositeExportDialog).props('modelValue')).toBe(true)
  })
})
