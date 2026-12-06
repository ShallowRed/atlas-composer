import type { TerritoryCode } from '@/types'
import type { ProjectionParameters } from '@/types/projection-parameters'
import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'

const GUADELOUPE = 'FR-GP' as TerritoryCode

const guadeloupe: ProjectionParameters = {
  projectionId: 'mercator',
  translateOffset: [100, 50],
  scaleMultiplier: 1.5,
  rotate: [61, -16, 0],
}

describe('presetDefaults store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('has no preset values when created', () => {
    expect(usePresetDefaultsStore().presetParameters).toEqual({})
  })

  it('compares a territory with the stored preset values, position included', () => {
    const store = usePresetDefaultsStore()
    store.storePresetDefaults({ [GUADELOUPE]: guadeloupe })

    expect(store.territoryDiffersFromPreset(GUADELOUPE, { ...guadeloupe })).toBe(false)
    expect(store.territoryDiffersFromPreset(GUADELOUPE, { ...guadeloupe, translateOffset: [0, 0] })).toBe(true)
    expect(store.territoryDiffersFromPreset(GUADELOUPE, { projectionId: 'mercator', rotate: [61, -16, 0] })).toBe(true)
  })

  it('compares a canvas with the default canvas when no canvas of a preset is stored', () => {
    const store = usePresetDefaultsStore()
    const defaultCanvas = { referenceScale: DEFAULT_REFERENCE_SCALE, dimensions: DEFAULT_CANVAS_DIMENSIONS }

    expect(store.referenceCanvas()).toEqual(defaultCanvas)
    expect(store.canvasDiffersFromPreset(defaultCanvas)).toBe(false)
    expect(store.canvasDiffersFromPreset({ ...defaultCanvas, referenceScale: DEFAULT_REFERENCE_SCALE + 50 })).toBe(true)
  })

  it('starts empty with a new Pinia instance', () => {
    usePresetDefaultsStore().storePresetDefaults({ [GUADELOUPE]: guadeloupe })
    setActivePinia(createPinia())

    expect(usePresetDefaultsStore().presetParameters).toEqual({})
  })
  describe('reference of a traced zone', () => {
    const ZONE_1 = 'ZZ-1' as TerritoryCode
    const ZONE_2 = 'ZZ-2' as TerritoryCode
    const proposalOf = (codes: TerritoryCode[], additions: TerritoryCode[]) =>
      ({ codes, additions, arrangement: 'insets-right', scaleMode: 'readable', reasons: { [ZONE_1]: 'eastWest', [ZONE_2]: 'eastWest' } }) as const

    it('enters the reference outside a proposal and leaves it when removed', () => {
      const store = usePresetDefaultsStore()
      store.addToReference(ZONE_1, guadeloupe)
      expect(store.presetParameters[ZONE_1]).toEqual(guadeloupe)

      store.removeFromReference(ZONE_1)
      expect(store.presetParameters).toEqual({})
    })

    it('makes the additions the composed territories when none of these remains, then empties the proposal', () => {
      const store = usePresetDefaultsStore()
      store.storeProposal(proposalOf([ZONE_1], [ZONE_2]))

      store.removeFromReference(ZONE_1)
      expect(store.proposal).toMatchObject({ codes: [ZONE_2], additions: [], reasons: { [ZONE_2]: 'eastWest' } })
      expect(store.proposal!.reasons).not.toHaveProperty(ZONE_1)

      store.removeFromReference(ZONE_2)
      expect(store.proposal).toBeNull()
    })
  })
})
