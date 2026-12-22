import type { GeoBounds } from '@atlas-composer/specification'
import type { AtlasId, TerritoryCode } from '@/types/branded'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openCompositeWithContours, openFreeWorldWithCartographer } from '@/__tests__/composite-utils'
import { err } from '@/core/types/result'
import { PresetLoader } from '@/services/presets/preset-loader'
import { useAppStore } from '@/stores/app'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useHistoryStore } from '@/stores/history'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useViewStore } from '@/stores/view'
import { createPresetId } from '@/types/branded'

const JAPAN = 'japan' as AtlasId
const MAIN = 'JP-MAIN' as TerritoryCode
const RYUKYU = 'JP-RYU' as TerritoryCode
const EUROPE_BOX: GeoBounds = [[-10, 35], [30, 60]]
const JAPAN_BOX: GeoBounds = [[139, 30], [146, 46]]

const scale = () => useParameterStore().getTerritoryParameters(MAIN).scaleMultiplier
const setScale = (value: number) => useParameterStore().setTerritoryParameter(MAIN, 'scaleMultiplier', value)

// A change and its step
function step(change: () => unknown) {
  change()
  useHistoryStore().record()
}

describe('the history of the composition', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  describe('of an atlas', () => {
    beforeEach(async () => {
      await openCompositeWithContours(JAPAN)
      useAppStore().state = 'ready'
    })

    it('starts without step at the opening', () => {
      expect(useCompositionStore()).toMatchObject({ canUndo: false, canRedo: false })
    })

    it('goes back step by step, and a new change drops the undone steps', () => {
      const composition = useCompositionStore()
      step(() => setScale(2))
      step(() => setScale(3))

      composition.undo()
      expect(scale()).toBe(2)
      expect(composition.canRedo).toBe(true)
      step(() => setScale(4))
      expect(composition.canRedo).toBe(false)
      composition.undo()
      expect(scale()).toBe(2)
      composition.redo()
      expect(scale()).toBe(4)
    })

    it('undoes a change that waits for its step', () => {
      const initial = scale()
      setScale(5)

      useCompositionStore().undo()
      expect(scale()).toBe(initial)
      useCompositionStore().redo()
      expect(scale()).toBe(5)
    })

    it('takes a territory unchecked, then checked again, for no step', () => {
      const composition = useCompositionStore()

      step(() => {
        composition.removeTerritoryFromComposite(RYUKYU)
        composition.addTerritoryToComposite(RYUKYU)
      })

      expect(composition.canUndo).toBe(false)
    })

    it('gives back the reference of Reset all with the composition that a layout replaces', async () => {
      const composition = useCompositionStore()
      composition.startProposal([MAIN, RYUKYU], { arrangement: 'insets-right', scaleMode: 'readable' })
      useHistoryStore().record()
      const { proposal } = usePresetDefaultsStore()
      await composition.loadPreset({ presetId: createPresetId('japan-standard') })
      useAppStore().state = 'ready'
      expect(usePresetDefaultsStore().proposal).toBeNull()

      composition.undo()

      expect(usePresetDefaultsStore().proposal).toEqual(proposal)
      expect(composition.differsFromReference).toBe(false)
    })

    it('undoes nothing during the load of a layout', () => {
      const composition = useCompositionStore()
      step(() => setScale(2))
      useAppStore().startLoadingPreset()

      composition.undo()

      expect(composition.canUndo).toBe(false)
      expect(useHistoryStore().hasPast).toBe(true)
    })

    it('is empty after a failed opening', async () => {
      const composition = useCompositionStore()
      step(() => setScale(2))
      vi.spyOn(PresetLoader, 'loadPreset').mockResolvedValue(err({ code: 'PRESET_UNKNOWN', presetId: 'none' }))

      await composition.initializeAtlas()

      expect(composition.canUndo).toBe(false)
      expect(useHistoryStore().back()).toBeNull()
    })
  })

  it('keeps the frames where the map drew them until the next render', async () => {
    const { cartographer } = await openFreeWorldWithCartographer()
    useAppStore().state = 'ready'
    const composition = useCompositionStore()
    step(() => composition.addZone(EUROPE_BOX))
    step(() => composition.addZone(JAPAN_BOX))
    cartographer!.customComposite!.build(960, 500)
    const drawn = cartographer!.customComposite!.getCompositionBorders()

    composition.undo()

    expect(cartographer!.customComposite!.getCompositionBorders()).toEqual(drawn)
  })

  it('goes back to the empty free world, then gives its zones back', async () => {
    await openFreeWorldWithCartographer()
    useAppStore().state = 'ready'
    const composition = useCompositionStore()
    const entries = useCompositionEntriesStore()
    step(() => composition.addZone(EUROPE_BOX))
    step(() => composition.addZone(JAPAN_BOX))
    const both = entries.entries.map(entry => ({ ...entry }))

    composition.undo()
    expect(entries.zoneCodes).toHaveLength(1)
    composition.undo()
    expect(entries.entries).toEqual([])
    expect(useViewStore().activeTerritoryCodes.size).toBe(0)
    composition.redo()
    composition.redo()

    expect(entries.entries).toEqual(both)
  })
})
