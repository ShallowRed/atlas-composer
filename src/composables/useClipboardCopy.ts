import { tryOnScopeDispose, useTimeoutFn } from '@vueuse/core'
import { readonly, ref } from 'vue'

type ClipboardCopyState = 'idle' | 'copied' | 'error'

const COPIED_RESET_MS = 2000
const ERROR_RESET_MS = 3000

export function useClipboardCopy() {
  const state = ref<ClipboardCopyState>('idle')
  const resetDelay = ref(COPIED_RESET_MS)
  const { start, stop } = useTimeoutFn(() => {
    state.value = 'idle'
  }, resetDelay, { immediate: false })

  let attempt = 0
  let disposed = false

  tryOnScopeDispose(() => {
    disposed = true
  })

  function reset() {
    attempt += 1
    stop()
    state.value = 'idle'
  }

  async function copy(source: string | (() => Promise<boolean>)): Promise<void> {
    const current = ++attempt
    stop()

    let succeeded = false
    try {
      if (typeof source === 'string') {
        await navigator.clipboard.writeText(source)
        succeeded = true
      }
      else {
        succeeded = await source()
      }
    }
    catch {
      succeeded = false
    }

    if (disposed || current !== attempt) {
      return
    }

    state.value = succeeded ? 'copied' : 'error'
    resetDelay.value = succeeded ? COPIED_RESET_MS : ERROR_RESET_MS
    start()
  }

  return {
    state: readonly(state),
    copy,
    reset,
  }
}
