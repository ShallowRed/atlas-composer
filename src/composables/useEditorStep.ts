import { readonly, ref, watch } from 'vue'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useViewState } from '@/composables/useViewState'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionEntriesStore } from '@/stores/composition-entries'

export const EDITOR_STEPS = ['atlas', 'zones', 'composition', 'export'] as const
export type EditorStep = typeof EDITOR_STEPS[number]

// The step of the editor, which the screen keeps while it is mounted
export function useEditorStep() {
  const atlasStore = useAtlasStore()
  const entriesStore = useCompositionEntriesStore()
  const { isFreeWorldMode } = useViewState()
  const { hasSelectedTerritory } = useSelectedTerritory()

  const step = ref<EditorStep>('composition')

  const isEmptyFreeWorld = () => isFreeWorldMode.value && entriesStore.zoneCodes.length === 0

  function go(target: EditorStep) {
    step.value = target
  }

  function leaveAtlas() {
    step.value = isEmptyFreeWorld() ? 'zones' : 'composition'
  }

  // An empty free world shows Zones, at its opening as after the removal of its last zone; another atlas shows Composition.
  // At the step Atlas, the person chooses the atlas and its layout before leaving it
  watch([() => atlasStore.selectedAtlasId, isFreeWorldMode, () => entriesStore.zoneCodes.length], ([atlasId], previous) => {
    if (step.value === 'atlas') {
      return
    }
    if (isEmptyFreeWorld()) {
      step.value = 'zones'
    }
    else if (atlasId !== previous?.[0]) {
      step.value = 'composition'
    }
  }, { immediate: true })

  // A territory chosen on the map or in the list opens its settings, except on Export where the map is a preview
  watch(hasSelectedTerritory, (selected) => {
    if (selected && step.value !== 'export') {
      step.value = 'composition'
    }
  })

  return { step: readonly(step), go, leaveAtlas }
}
