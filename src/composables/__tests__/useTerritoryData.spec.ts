import type { Territory } from '@/types'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { describe, expect, it, onTestFinished } from 'vitest'
import { openCompositeWithContours, startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useTerritoryData } from '@/composables/useTerritoryData'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useGeoDataStore } from '@/stores/geoData'
import { useViewStore } from '@/stores/view'
import { createPresetId } from '@/types/branded'

const ATLAS_ID = 'france' as AtlasId
const GUADELOUPE = 'FR-GP' as TerritoryCode
const MARTINIQUE = 'FR-MQ' as TerritoryCode

function territory(code: TerritoryCode, name: string): Territory {
  return { code, name, area: 1000, region: 'Caribbean', data: { type: 'FeatureCollection', features: [] } }
}

// The unified view lists the territories of the topology that its territory mode keeps
async function openUnifiedTerritories(codes: TerritoryCode[]) {
  await startApplication(ATLAS_ID)
  useGeoDataStore().territoriesData = [territory(GUADELOUPE, 'Guadeloupe'), territory(MARTINIQUE, 'Martinique')]
  useViewStore().setActiveTerritories(codes)
  useViewStore().viewMode = 'unified'
  useViewStore().territoryMode = 'all-territories'
}

const listedCodes = () => withSetup(useTerritoryData).territories.value.map(({ code }) => code)

describe('useTerritoryData', () => {
  it('lists the territories of the topology outside the custom composite', async () => {
    await openUnifiedTerritories([GUADELOUPE, MARTINIQUE])

    expect(withSetup(useTerritoryData).territories.value).toEqual([
      { code: GUADELOUPE, name: 'Guadeloupe' },
      { code: MARTINIQUE, name: 'Martinique' },
    ])
  })

  it('lists nothing in the custom composite without active entry', async () => {
    await startApplication(ATLAS_ID)
    useCompositionEntriesStore().setEntries([{ code: GUADELOUPE, name: 'Guadeloupe' }])
    useViewStore().setActiveTerritories([])
    useViewStore().viewMode = 'composite-custom'

    expect(listedCodes()).toEqual([])
  })

  it('lists the active entries of the custom composite in their order, a zone with its name', async () => {
    const locale = i18n.global.locale.value
    i18n.global.locale.value = 'en'
    onTestFinished(() => {
      i18n.global.locale.value = locale
    })
    await openCompositeWithContours(ATLAS_ID)
    const zone = useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    const entries = useCompositionEntriesStore().entries.filter(({ code }) => useViewStore().activeTerritoryCodes.has(code))

    expect(listedCodes()).toEqual(entries.map(({ code }) => code))
    expect(withSetup(useTerritoryData).territories.value[0]).toEqual({ code: zone, name: 'Zone 1' })
  })

  it('follows the order of the file of france-proportional, where FR-MF comes before FR-BL', async () => {
    await openCompositeWithContours(ATLAS_ID)
    await useCompositionStore().loadPreset({ presetId: createPresetId('france-proportional') })
    const codes = listedCodes()

    expect(codes.indexOf('FR-MF' as TerritoryCode)).toBeLessThan(codes.indexOf('FR-BL' as TerritoryCode))
  })
})
