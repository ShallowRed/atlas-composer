import type { History } from '@/core/history'
import type { CompositionState } from '@/core/presets'

import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { defineStore } from 'pinia'
import { computed, shallowRef, toRaw } from 'vue'
import { recordState, redoState, startHistory, undoState } from '@/core/history'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { useBordersStore } from '@/stores/borders'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useViewStore } from '@/stores/view'

// The states of the open composition that the editor can go back to. src/stores/composition.ts imports it and applies the states,
// so this store reads the composition in the other stores and does not import that store
export const useHistoryStore = defineStore('history', () => {
  const bordersStore = useBordersStore()
  const entriesStore = useCompositionEntriesStore()
  const parameterStore = useParameterStore()
  const presetDefaults = usePresetDefaultsStore()
  const projectionStore = useProjectionStore()
  const viewStore = useViewStore()

  // Null from the start of an opening to its success
  const history = shallowRef<History<CompositionState> | null>(null)

  const hasPast = computed(() => history.value !== null && history.value.past.length > 0)
  const hasFuture = computed(() => history.value !== null && history.value.future.length > 0)

  // The composition as applyCompositionState of src/stores/composition.ts takes it. The entries, the reference and the proposal
  // are replaced at each change, so their raw values stay as they are; the set of the active codes changes in place
  function currentState() {
    const { referenceScale, canvasDimensions } = projectionStore
    const { presetId, proposal } = presetDefaults
    return {
      territoryParameters: parameterStore.getAllParameters(),
      activeTerritories: [...viewStore.activeTerritoryCodes].sort(),
      entries: toRaw(entriesStore.entries),
      canvas: {
        referenceScale: referenceScale ?? DEFAULT_REFERENCE_SCALE,
        dimensions: { ...(canvasDimensions ?? DEFAULT_CANVAS_DIMENSIONS) },
      },
      reference: { territoryParameters: toRaw(presetDefaults.presetParameters), canvas: toRaw(presetDefaults.referenceCanvas()) },
      layoutZones: toRaw(entriesStore.layoutZoneCodes),
      borders: bordersStore.rule,
      ...(proposal && { proposal: toRaw(proposal) }),
      ...(presetId && { presetId }),
    } satisfies CompositionState
  }

  // The opened composition, which no step precedes
  function start(): void {
    history.value = startHistory(currentState())
  }

  function stop(): void {
    history.value = null
  }

  // The changes since the last step make one step
  function record(): void {
    if (history.value) {
      history.value = recordState(history.value, currentState())
    }
  }

  // Records the changes that wait for a step, then gives the state to apply, or null when there is none
  function move(step: typeof undoState | typeof redoState): CompositionState | null {
    record()
    if (!history.value) {
      return null
    }
    const moved = step(history.value)
    if (moved === history.value) {
      return null
    }
    history.value = moved
    return moved.present
  }

  return {
    hasPast,
    hasFuture,
    currentState,
    start,
    stop,
    record,
    back: () => move(undoState),
    forward: () => move(redoState),
  }
})
