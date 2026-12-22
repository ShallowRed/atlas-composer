import { useEventListener } from '@vueuse/core'
import { shallowRef } from 'vue'

const MAIN_BUTTON = 1

// Whether a finger or the main button is down, known in the capture phase, before the page reacts to the press.
// The buttons property tells it even when the release was lost, on a native menu for example
export function usePointerHeld() {
  const isPointerHeld = shallowRef(false)
  // Each finger is a pointer: the release of one leaves the others down
  const heldPointers = new Set<number>()

  useEventListener(window, ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'], ({ buttons, pointerId }: PointerEvent) => {
    if (buttons & MAIN_BUTTON) {
      heldPointers.add(pointerId)
    }
    else {
      heldPointers.delete(pointerId)
    }
    isPointerHeld.value = heldPointers.size > 0
  }, { capture: true, passive: true })

  return isPointerHeld
}
