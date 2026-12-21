import { createGlobalState, useEventListener } from '@vueuse/core'
import { computed, shallowRef } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import i18n from '@/i18n'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useSavedCompositionStore } from '@/stores/saved-composition'

interface PendingLoss {
  title: string
  message: string
  resolve: (confirmed: boolean) => void
}

// One confirmation at a time for the whole page, which CompositionLossDialog shows
const usePendingLoss = createGlobalState(() => shallowRef<PendingLoss | null>(null))

// An action that replaces the composition of the tab loses its traced zones: it asks first, and goes on at once without zone.
// Leaving the editor loses only the changes that the browser storage does not hold
export function useCompositionLossGuard() {
  const entriesStore = useCompositionEntriesStore()
  const savedComposition = useSavedCompositionStore()
  const pending = usePendingLoss()

  const hasZones = computed(() => entriesStore.tracedZoneCodes.length > 0)

  function answer(confirmed: boolean) {
    const current = pending.value
    pending.value = null
    current?.resolve(confirmed)
  }

  function ask(title: string, message: string): Promise<boolean> {
    answer(false)
    return new Promise((resolve) => {
      pending.value = { title, message, resolve }
    })
  }

  function confirmLoss(action: string): Promise<boolean> {
    return hasZones.value ? ask(i18n.global.t('zones.loss.title'), i18n.global.t('zones.loss.message', { action })) : Promise.resolve(true)
  }

  // Writes the last changes, and gives whether some of them stay unwritten
  function leavesUnsaved(): boolean {
    savedComposition.save({ leaving: true })
    return savedComposition.isUnsaved
  }

  // The page of the editor: with unwritten changes, leaving it asks first, and the browser warns before a reload or the closing of the tab
  function guardPage() {
    onBeforeRouteLeave(() => leavesUnsaved() ? ask(i18n.global.t('zones.loss.leaveTitle'), i18n.global.t('zones.loss.unsaved')) : true)
    useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
      if (leavesUnsaved()) {
        event.preventDefault()
      }
    })
  }

  return {
    hasZones,
    pendingTitle: computed(() => pending.value?.title),
    pendingMessage: computed(() => pending.value?.message ?? null),
    confirmLoss,
    answer,
    guardPage,
  }
}
