import type { AtlasId } from '@/types/branded'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useMapWatchers } from '@/composables/useMapWatchers'
import { ok } from '@/core/types/result'
import { loadDepartments } from '@/services/data/departments'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useDepartmentsStore } from '@/stores/departments'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'
import { createTerritoryCode } from '@/types/branded'

vi.mock('@/services/data/departments', () => ({ loadDepartments: vi.fn() }))

function watchMap() {
  const callbacks = {
    onCanvasDimensionsChange: vi.fn(async () => {}),
    onReferenceScaleChange: vi.fn(async () => {}),
    onDependenciesChange: vi.fn(async () => {}),
    onBasemapChange: vi.fn(),
    onOverlaysChange: vi.fn(),
  }
  withSetup(() => useMapWatchers(callbacks))
  return callbacks
}

describe('useMapWatchers', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
  })

  it('redraws the basemap only for another basemap', async () => {
    const uiStore = useUIStore()
    uiStore.basemap = 'relief'
    const callbacks = watchMap()

    uiStore.basemap = 'imagery'
    await nextTick()

    expect(callbacks.onBasemapChange).toHaveBeenCalledOnce()
    expect(callbacks.onDependenciesChange).not.toHaveBeenCalled()
  })

  it('redraws overlays in place when borders, limits, labels or graticule are toggled', async () => {
    const uiStore = useUIStore()
    const callbacks = watchMap()

    uiStore.showCompositionBorders = !uiStore.showCompositionBorders
    await nextTick()
    uiStore.showMapLimits = !uiStore.showMapLimits
    await nextTick()
    uiStore.showFrameLabels = !uiStore.showFrameLabels
    await nextTick()
    uiStore.showGraticule = !uiStore.showGraticule
    await nextTick()

    expect(callbacks.onOverlaysChange).toHaveBeenCalledTimes(4)
    expect(callbacks.onDependenciesChange).not.toHaveBeenCalled()
    expect(callbacks.onBasemapChange).not.toHaveBeenCalled()
  })

  it('redraws overlays in place when the departments show and hide', async () => {
    await useCompositionStore().initializeAtlas()
    vi.mocked(loadDepartments).mockResolvedValue(ok({ type: 'MultiLineString', coordinates: [[[2, 47], [3, 47]]] }))
    const callbacks = watchMap()

    await useDepartmentsStore().setShown(true)
    await nextTick()
    await useDepartmentsStore().setShown(false)
    await nextTick()

    expect(callbacks.onOverlaysChange).toHaveBeenCalledTimes(2)
    expect(callbacks.onDependenciesChange).not.toHaveBeenCalled()
  })

  it('redraws the labels in place when a zone takes another name', async () => {
    await startApplication('europe' as AtlasId)
    await useCompositionStore().initializeAtlas()
    const [zone] = useCompositionEntriesStore().zoneCodes
    useUIStore().showFrameLabels = true
    const callbacks = watchMap()

    useCompositionStore().renameZone(zone!, 'Mainland')
    await nextTick()

    expect(callbacks.onOverlaysChange).toHaveBeenCalledOnce()
    expect(callbacks.onDependenciesChange).not.toHaveBeenCalled()
  })

  it('draws the map again when the territories gain or lose their fill', async () => {
    const uiStore = useUIStore()
    const callbacks = watchMap()

    uiStore.basemap = 'none'
    await nextTick()
    uiStore.basemap = 'relief'
    await nextTick()

    expect(callbacks.onDependenciesChange).toHaveBeenCalledTimes(2)
    expect(callbacks.onBasemapChange).not.toHaveBeenCalled()
  })

  it('draws the map again when an active territory replaces another', async () => {
    const viewStore = useViewStore()
    viewStore.setActiveTerritories(['FR-MET', 'FR-RE'].map(createTerritoryCode))
    const callbacks = watchMap()

    viewStore.setActiveTerritories(['FR-MET', 'FR-GP'].map(createTerritoryCode))
    await nextTick()

    expect(callbacks.onDependenciesChange).toHaveBeenCalledOnce()
  })
})
