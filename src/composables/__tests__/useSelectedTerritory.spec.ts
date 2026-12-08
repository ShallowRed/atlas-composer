import type { Territory } from '@/types'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { describe, expect, it } from 'vitest'
import { startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'

const ATLAS_ID = 'france' as AtlasId
const GUADELOUPE = 'FR-GP' as TerritoryCode
const MARTINIQUE = 'FR-MQ' as TerritoryCode

function territory(code: TerritoryCode, name: string): Territory {
  return { code, name, area: 1000, region: 'Caribbean', data: { type: 'FeatureCollection', features: [] } }
}

async function openList() {
  await startApplication(ATLAS_ID)
  useGeoDataStore().territoriesData = [territory(GUADELOUPE, 'Guadeloupe'), territory(MARTINIQUE, 'Martinique')]
  const viewStore = useViewStore()
  viewStore.setActiveTerritories([GUADELOUPE, MARTINIQUE])
  // In the custom composite, each active code has an entry
  useCompositionEntriesStore().setEntries([{ code: GUADELOUPE, name: 'Guadeloupe' }, { code: MARTINIQUE, name: 'Martinique' }])
  const selection = withSetup(useSelectedTerritory)
  selection.clearSelection()
  return selection
}

describe('useSelectedTerritory', () => {
  it('selects a territory of the list', async () => {
    const { selectTerritory, selectedTerritory } = await openList()

    selectTerritory(MARTINIQUE)

    expect(selectedTerritory.value).toEqual({ code: MARTINIQUE, name: 'Martinique' })
  })

  it('ignores a code outside the list', async () => {
    const { selectTerritory, hasSelectedTerritory } = await openList()

    selectTerritory('75')

    expect(hasSelectedTerritory.value).toBe(false)
  })
})
