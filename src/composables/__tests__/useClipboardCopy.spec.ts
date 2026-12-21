import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { useClipboardCopy } from '@/composables/useClipboardCopy'

function mountClipboardCopy() {
  let api!: ReturnType<typeof useClipboardCopy>
  const wrapper = mount(defineComponent({
    setup() {
      api = useClipboardCopy()
      return () => null
    },
  }))
  return { wrapper, api }
}

describe('useClipboardCopy', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('writes a string to navigator.clipboard and resets copied state after 2 seconds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { api } = mountClipboardCopy()

    expect(api.state.value).toBe('idle')
    await api.copy('hello')

    expect(writeText).toHaveBeenCalledWith('hello')
    expect(api.state.value).toBe('copied')

    vi.advanceTimersByTime(1999)
    expect(api.state.value).toBe('copied')

    vi.advanceTimersByTime(1)
    expect(api.state.value).toBe('idle')
  })

  it('sets error state when clipboard write throws or callback returns false and resets after 3 seconds', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const { api } = mountClipboardCopy()

    await api.copy('hello')
    expect(api.state.value).toBe('error')

    vi.advanceTimersByTime(2999)
    expect(api.state.value).toBe('error')

    vi.advanceTimersByTime(1)
    expect(api.state.value).toBe('idle')

    await api.copy(async () => false)
    expect(api.state.value).toBe('error')
    vi.advanceTimersByTime(3000)
    expect(api.state.value).toBe('idle')
  })

  it('cancels an active timer on reset and ignores stale in-flight copies', async () => {
    const { api } = mountClipboardCopy()
    let resolveFirst!: (value: boolean) => void
    const first = new Promise<boolean>((resolve) => {
      resolveFirst = resolve
    })

    const firstCopy = api.copy(() => first)
    api.reset()
    resolveFirst(true)
    await firstCopy
    expect(api.state.value).toBe('idle')

    await api.copy(async () => true)
    expect(api.state.value).toBe('copied')
    api.reset()
    expect(api.state.value).toBe('idle')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clears a pending reset timer when unmounted', async () => {
    const { wrapper, api } = mountClipboardCopy()

    await api.copy(async () => true)
    expect(api.state.value).toBe('copied')
    expect(vi.getTimerCount()).toBe(1)

    wrapper.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores an in-flight copy resolving after unmount', async () => {
    const { wrapper, api } = mountClipboardCopy()

    let resolveLate!: (value: boolean) => void
    const lateCopy = api.copy(() => new Promise<boolean>((resolve) => {
      resolveLate = resolve
    }))

    wrapper.unmount()
    resolveLate(true)
    await lateCopy

    expect(api.state.value).toBe('idle')
    expect(vi.getTimerCount()).toBe(0)
  })
})
