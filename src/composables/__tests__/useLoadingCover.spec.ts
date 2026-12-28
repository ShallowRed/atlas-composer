import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { withSetup } from '@/__tests__/test-utils'
import { useLoadingCover } from '@/composables/useLoadingCover'
import { TRANSITION_DURATION } from '@/config/transitions'

const { loadingDelay, minLoadingDisplay } = TRANSITION_DURATION

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('leaves the map in sight during a quick loading', async () => {
  const isLoading = ref(true)
  const isCovered = withSetup(() => useLoadingCover(isLoading))
  vi.advanceTimersByTime(loadingDelay - 1)
  isLoading.value = false
  await nextTick()
  vi.advanceTimersByTime(minLoadingDisplay)
  expect(isCovered.value).toBe(false)
})

it('covers the map of a longer loading for a minimum time', async () => {
  const isLoading = ref(true)
  const isCovered = withSetup(() => useLoadingCover(isLoading))
  vi.advanceTimersByTime(loadingDelay)
  expect(isCovered.value).toBe(true)

  isLoading.value = false
  await nextTick()
  vi.advanceTimersByTime(minLoadingDisplay - 1)
  expect(isCovered.value).toBe(true)
  vi.advanceTimersByTime(1)
  expect(isCovered.value).toBe(false)
})
