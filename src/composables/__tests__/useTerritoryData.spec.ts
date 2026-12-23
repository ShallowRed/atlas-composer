import type { AtlasId, TerritoryCode } from '@/types/branded'
import { describe, expect, it, onTestFinished } from 'vitest'
import { openCompositeWithContours, startApplication } from '@/__tests__/composite-utils'
import { withSetup } from '@/__tests__/test-utils'
import { useTerritoryData } from '@/composables/useTerritoryData'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useViewStore } from '@/stores/view'
import { createPresetId } from '@/types/branded'

const ATLAS_ID = 'france' as AtlasId
const GUADELOUPE = 'FR-GP' as TerritoryCode

const listedCodes = () => withSetup(useTerritoryData).territories.value.map(({ code }) => code)

describe('useTerritoryData', () => {
  it('lists nothing without active entry', async () => {
    await startApplication(ATLAS_ID)
    useCompositionEntriesStore().setEntries([{ code: GUADELOUPE, name: 'Guadeloupe' }])
    useViewStore().setActiveTerritories([])

    expect(listedCodes()).toEqual([])
  })

  it('lists the active entries in their order, a zone with its name', async () => {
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

  it('follows the order of the file of france-inhabited-equal, where FR-MF comes before FR-BL', async () => {
    await openCompositeWithContours(ATLAS_ID)
    await useCompositionStore().loadPreset({ presetId: createPresetId('france-inhabited-equal') })
    const codes = listedCodes()

    expect(codes.indexOf('FR-MF' as TerritoryCode)).toBeLessThan(codes.indexOf('FR-BL' as TerritoryCode))
  })
})
