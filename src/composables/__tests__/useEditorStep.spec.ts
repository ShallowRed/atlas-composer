import type { AtlasId, TerritoryCode } from '@/types/branded'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { openCompositeWithContours, openFreeWorldWithCartographer, startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useEditorStep } from '@/composables/useEditorStep'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'
import { useCompositionStore } from '@/stores/composition'

const FRANCE = 'france' as AtlasId
const JAPAN = 'japan' as AtlasId
const GUADELOUPE = 'FR-GP' as TerritoryCode
const ZONE: [[number, number], [number, number]] = [[5, 43.5], [16, 48.5]]

// The selection of a territory is a state of the module, which each case leaves empty
let clearSelection = () => {}

function setUpStep() {
  const { step, go, leaveAtlas } = withSetup(useEditorStep)
  const selection = withSetup(useSelectedTerritory)
  clearSelection = selection.clearSelection
  return { step, go, leaveAtlas, selectTerritory: selection.selectTerritory }
}

describe('useEditorStep', () => {
  afterEach(() => {
    clearSelection()
  })

  it('opens an atlas on Composition', async () => {
    await openCompositeWithContours(FRANCE)
    const { step } = setUpStep()

    expect(step.value).toBe('composition')
  })

  it('opens the empty free world on Zones, from the link of the free world too', async () => {
    await startApplication(FRANCE)
    await useCompositionStore().initializeAtlas()
    const { step } = setUpStep()

    await useCompositionStore().startMapView({ atlas: FREE_WORLD_ATLAS_ID, territories: new Map() })
    await flushPromises()

    expect(step.value).toBe('zones')
  })

  it('opens on Composition the atlas of a link, when the store keeps an empty free world', async () => {
    await openFreeWorldWithCartographer()
    const { step } = setUpStep()
    expect(step.value).toBe('zones')

    await useCompositionStore().startMapView({ atlas: JAPAN, territories: new Map() })
    await flushPromises()

    expect(step.value).toBe('composition')
  })

  it('keeps Zones after the first zone, and goes back to Zones when the last zone leaves, from Composition and from Export', async () => {
    await openFreeWorldWithCartographer()
    const { step, go } = setUpStep()
    const compositionStore = useCompositionStore()

    const first = compositionStore.addZone(ZONE)
    await nextTick()
    expect(step.value).toBe('zones')

    go('composition')
    compositionStore.removeZone(first)
    await nextTick()
    expect(step.value).toBe('zones')

    const second = compositionStore.addZone(ZONE)
    go('export')
    await nextTick()
    compositionStore.removeZone(second)
    await nextTick()
    expect(step.value).toBe('zones')
  })

  it('keeps Composition when the person chooses it in an empty free world', async () => {
    await openFreeWorldWithCartographer()
    const { step, go } = setUpStep()

    go('composition')
    await nextTick()

    expect(step.value).toBe('composition')
  })

  it('opens Composition when another atlas opens', async () => {
    await openCompositeWithContours(FRANCE)
    const { step, go } = setUpStep()

    go('export')
    await useCompositionStore().selectAtlas(JAPAN)
    await flushPromises()

    expect(step.value).toBe('composition')
  })

  it('opens Composition when a territory is selected outside Export, and stays on Export otherwise', async () => {
    await openCompositeWithContours(FRANCE)
    const { step, go, selectTerritory } = setUpStep()

    go('zones')
    selectTerritory(GUADELOUPE)
    await nextTick()
    expect(step.value).toBe('composition')

    clearSelection()
    await nextTick()
    go('export')
    selectTerritory(GUADELOUPE)
    await nextTick()
    expect(step.value).toBe('export')
  })

  it('keeps the step Atlas when the free world opens and the previous atlas comes back', async () => {
    await openCompositeWithContours(FRANCE)
    const { step, go } = setUpStep()
    const compositionStore = useCompositionStore()

    go('atlas')
    await compositionStore.openFreeWorld()
    await flushPromises()
    expect(step.value).toBe('atlas')

    await compositionStore.selectAtlas(FRANCE)
    await flushPromises()
    expect(step.value).toBe('atlas')
  })

  it('leaves the step Atlas for Zones in an empty free world, and for Composition otherwise', async () => {
    await openFreeWorldWithCartographer()
    const { step, go, leaveAtlas } = setUpStep()
    const compositionStore = useCompositionStore()

    go('atlas')
    leaveAtlas()
    expect(step.value).toBe('zones')

    go('atlas')
    compositionStore.addZone(ZONE)
    await nextTick()
    leaveAtlas()
    expect(step.value).toBe('composition')

    go('atlas')
    await compositionStore.selectAtlas(JAPAN)
    await flushPromises()
    leaveAtlas()
    expect(step.value).toBe('composition')
  })
})
