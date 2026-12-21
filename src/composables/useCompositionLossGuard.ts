import { createGlobalState, useEventListener } from '@vueuse/core'
import { computed, shallowRef } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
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
  const compositionStore = useCompositionStore()
  const entriesStore = useCompositionEntriesStore()
  const savedComposition = useSavedCompositionStore()
  const pending = usePendingLoss()

  // After a failed opening, the zones left in the tab are those of the saved composition, whose replacement has its own question,
  // or zones whose loss the person already accepted
  const losesZones = computed(() =>
    entriesStore.tracedZoneCodes.length > 0 && !(compositionStore.hasOpeningFailed && savedComposition.pendingReplacement))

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
    return losesZones.value ? ask(i18n.global.t('zones.loss.title'), i18n.global.t('zones.loss.message', { action })) : Promise.resolve(true)
  }

  // Writes the last changes, and gives whether some of them stay unwritten
  function leavesUnsaved(): boolean {
    savedComposition.save({ leaving: true })
    return savedComposition.isUnsaved
  }

  function askLeave(): Promise<boolean> {
    const replacement = savedComposition.pendingReplacement
    const message = replacement
      ? i18n.global.t('zones.loss.notReplaced', { date: i18n.global.d(replacement.date, { dateStyle: 'long' }) })
      : i18n.global.t('zones.loss.unsaved')
    return ask(i18n.global.t('zones.loss.leaveTitle'), message)
  }

  // The page of the editor: with unwritten changes, leaving it asks first, and the browser warns before a reload or the closing of the tab
  function guardPage() {
    onBeforeRouteLeave(() => leavesUnsaved() ? askLeave() : true)
    useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent) => {
      if (leavesUnsaved()) {
        event.preventDefault()
      }
    })
  }

  return {
    pendingTitle: computed(() => pending.value?.title),
    pendingMessage: computed(() => pending.value?.message ?? null),
    confirmLoss,
    answer,
    guardPage,
  }
}
