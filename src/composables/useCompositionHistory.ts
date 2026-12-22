import { useDebounceFn, useEventListener } from '@vueuse/core'
import { onBeforeUnmount } from 'vue'
import { useOpenDialogs } from '@/composables/useOpenDialogs'
import { COMPOSITION_FILE_STORES } from '@/composables/useSavedComposition'
import { historyShortcut } from '@/core/history'
import { useCompositionStore } from '@/stores/composition'
import { useHistoryStore } from '@/stores/history'

// Groups the changes of a key held down, or of close presses of the arrows, into one step
const STEP_DELAY = 400

// A text field undoes its own typing. A number field, a spinbutton, stops the shortcut while it holds a typed value that is not committed
const TEXT_FIELDS = 'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [role="spinbutton"])'

// Records the changes of the composition as steps, and undoes them from the keyboard, while the editor is mounted.
// A press of the pointer and what it changes, such as a whole drag, make one step
export function useCompositionHistory() {
  const compositionStore = useCompositionStore()
  const historyStore = useHistoryStore()
  const { topDialog } = useOpenDialogs()

  const pressedPointers = new Set<number>()
  const recordLater = useDebounceFn(() => {
    // A drag that pauses goes on as the same step
    if (pressedPointers.size === 0) {
      historyStore.record()
    }
  }, STEP_DELAY)

  for (const useStore of COMPOSITION_FILE_STORES) {
    useStore().$subscribe(() => void recordLater())
  }

  // In the capture phase, before the press changes the composition
  useEventListener(window, 'pointerdown', ({ pointerId }: PointerEvent) => {
    if (pressedPointers.size === 0) {
      historyStore.record()
    }
    pressedPointers.add(pointerId)
  }, { capture: true })

  useEventListener(window, ['pointerup', 'pointercancel'], ({ pointerId }: PointerEvent) => {
    pressedPointers.delete(pointerId)
    void recordLater()
  }, { capture: true })

  useEventListener(document, 'keydown', (event: KeyboardEvent) => {
    const shortcut = historyShortcut(event)
    if (!shortcut || topDialog.value || (event.target as Element | null)?.closest?.(TEXT_FIELDS)) {
      return
    }
    event.preventDefault()
    // The move of a drag starts from the position before it: a change of the composition under it would come back at the next move
    if (pressedPointers.size === 0) {
      compositionStore[shortcut]()
    }
  })

  onBeforeUnmount(() => recordLater.cancel())
}
