import { createGlobalState, useEventListener } from '@vueuse/core'
import { computed, shallowRef } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useCompositionEntriesStore } from '@/stores/composition-entries'

interface PendingLoss {
  action: string
  resolve: (confirmed: boolean) => void
}

// One confirmation at a time for the whole page, which CompositionLossDialog shows
const usePendingLoss = createGlobalState(() => shallowRef<PendingLoss | null>(null))

// A traced zone exists only in the tab: an action that replaces the composition asks first, and goes on at once without zone
export function useCompositionLossGuard() {
  const entriesStore = useCompositionEntriesStore()
  const pending = usePendingLoss()

  const hasZones = computed(() => entriesStore.tracedZoneCodes.length > 0)

  function answer(confirmed: boolean) {
    const current = pending.value
    pending.value = null
    current?.resolve(confirmed)
  }

  function confirmLoss(action: string): Promise<boolean> {
    if (!hasZones.value) {
      return Promise.resolve(true)
    }
    answer(false)
    return new Promise((resolve) => {
      pending.value = { action, resolve }
    })
  }

  // The page that holds the composition: leaving it asks first, and the browser warns before a reload or the closing of the tab
  function guardPage(leaveAction: () => string) {
    onBeforeRouteLeave(() => confirmLoss(leaveAction()))
    useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
      if (hasZones.value) {
        event.preventDefault()
      }
    })
  }

  return { hasZones, pendingAction: computed(() => pending.value?.action ?? null), confirmLoss, answer, guardPage }
}
