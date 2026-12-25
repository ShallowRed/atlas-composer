import { useDebounceFn, useEventListener } from '@vueuse/core'
import { onBeforeUnmount } from 'vue'
import { useBordersStore } from '@/stores/borders'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useProjectionStore } from '@/stores/projection'
import { useSavedCompositionStore } from '@/stores/saved-composition'
import { useViewStore } from '@/stores/view'

// The stores whose state enters the composition file and changes outside an opening of an atlas
export const COMPOSITION_FILE_STORES = [
  useBordersStore,
  useCompositionEntriesStore,
  useParameterStore,
  useProjectionStore,
  useViewStore,
  usePresetDefaultsStore,
] as const

// Groups the writings of a drag, since the browser storage blocks the page during a writing
const SAVE_DELAY = 500

// Saves the composition after its changes, while the editor is mounted
export function useSavedComposition() {
  const savedComposition = useSavedCompositionStore()
  const saveLater = useDebounceFn(() => savedComposition.save(), SAVE_DELAY)

  for (const useStore of COMPOSITION_FILE_STORES) {
    useStore().$subscribe(() => {
      savedComposition.markChanged()
      void saveLater()
    })
  }

  // The last event that a page receives reliably, on a phone in particular
  useEventListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      savedComposition.save({ leaving: true })
    }
  })

  onBeforeUnmount(() => {
    saveLater.cancel()
    savedComposition.save({ leaving: true })
  })
}
