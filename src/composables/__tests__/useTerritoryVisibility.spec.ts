import type { AtlasId, TerritoryCode } from '@/types/branded'
import { beforeEach, describe, expect, it } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { useTerritoryVisibility } from '@/composables/useTerritoryVisibility'
import { useAppStore } from '@/stores/app'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useViewStore } from '@/stores/view'

describe('useTerritoryVisibility', () => {
  beforeEach(async () => {
    await startApplication('france' as AtlasId)
  })

  it('shows no empty state while the application loads, before the territories arrive', () => {
    useAppStore().startLoadingAtlas()

    expect(useTerritoryVisibility().shouldShowEmptyState.value).toBe(false)
  })

  it('shows the empty state of a loaded atlas without active territory', () => {
    useAppStore().setReady()

    expect(useTerritoryVisibility().shouldShowEmptyState.value).toBe(true)
  })

  it('shows the empty state of the custom composite once its list is empty, and not before', async () => {
    useAppStore().setReady()
    useViewStore().viewMode = 'composite-custom'
    useCompositionEntriesStore().setEntries([{ code: 'ZZ-1' as TerritoryCode, name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] }])
    useViewStore().setActiveTerritories(['ZZ-1' as TerritoryCode])
    expect(useTerritoryVisibility().shouldShowEmptyState.value).toBe(false)

    useViewStore().setActiveTerritories([])
    expect(useTerritoryVisibility().shouldShowEmptyState.value).toBe(true)
  })
})
