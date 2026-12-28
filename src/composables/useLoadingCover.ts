import type { Ref } from 'vue'
import { onScopeDispose, readonly, shallowRef, watch } from 'vue'
import { TRANSITION_DURATION } from '@/config/transitions'

// Whether a map that loads is covered: only when the loading lasts, and then long enough to be seen
export function useLoadingCover(isLoading: Ref<boolean>) {
  const isCovered = shallowRef(false)
  let coveredAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  watch(isLoading, (loading) => {
    clearTimeout(timer)
    if (loading && !isCovered.value) {
      timer = setTimeout(() => {
        isCovered.value = true
        coveredAt = Date.now()
      }, TRANSITION_DURATION.loadingDelay)
    }
    else if (!loading && isCovered.value) {
      timer = setTimeout(() => isCovered.value = false, coveredAt + TRANSITION_DURATION.minLoadingDisplay - Date.now())
    }
  }, { immediate: true })
  onScopeDispose(() => clearTimeout(timer))

  return readonly(isCovered)
}
