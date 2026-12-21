import type { TerritoryCode } from '@/types/branded'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useCompositionLossGuard } from '@/composables/useCompositionLossGuard'
import i18n from '@/i18n'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useSavedCompositionStore } from '@/stores/saved-composition'

const ZONE = { code: 'ZZ-1' as TerritoryCode, name: 'Zone 1', bounds: [[5, 43.5], [16, 48.5]] as [[number, number], [number, number]] }
const REPLACEMENT = { text: '{}', atlasId: null, date: 0, tracedZoneCount: 1 }

describe('useCompositionLossGuard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'en'
  })

  afterEach(() => {
    useCompositionLossGuard().answer(false)
  })

  it('goes on at once without zone', async () => {
    const { confirmLoss, pendingMessage } = useCompositionLossGuard()

    expect(await confirmLoss('Opening this atlas')).toBe(true)
    expect(pendingMessage.value).toBeNull()
  })

  it('goes on at once with the zone of a layout', async () => {
    useCompositionEntriesStore().setEntries([ZONE], { fromLayout: true })

    expect(await useCompositionLossGuard().confirmLoss('Opening this atlas')).toBe(true)
  })

  it('asks once the zone of a layout has another name', () => {
    useCompositionEntriesStore().setEntries([ZONE], { fromLayout: true })
    useCompositionEntriesStore().renameEntry(ZONE.code, 'Continent')
    const guard = useCompositionLossGuard()

    void guard.confirmLoss('Opening this atlas')

    expect(guard.pendingMessage.value).toBe('Opening this atlas replaces the composition and its traced zones.')
    guard.answer(false)
  })

  it('leaves the question to the replacement of the saved composition after a failed opening', async () => {
    useCompositionEntriesStore().setEntries([ZONE])
    const guard = useCompositionLossGuard()
    vi.spyOn(useCompositionStore(), 'hasOpeningFailed', 'get').mockReturnValue(true)
    void guard.confirmLoss('Opening this atlas')
    expect(guard.pendingMessage.value).not.toBeNull()
    guard.answer(false)

    useSavedCompositionStore().pendingReplacement = REPLACEMENT
    expect(await guard.confirmLoss('Opening this atlas')).toBe(true)
  })

  it('asks with a zone while the replacement of the saved composition waits for its answer, without failed opening', () => {
    useCompositionEntriesStore().setEntries([ZONE])
    useSavedCompositionStore().pendingReplacement = REPLACEMENT
    const guard = useCompositionLossGuard()

    void guard.confirmLoss('Opening this atlas')

    expect(guard.pendingMessage.value).not.toBeNull()
  })

  it('asks with a zone, and goes on on Continue only', async () => {
    useCompositionEntriesStore().setEntries([ZONE])
    const guard = useCompositionLossGuard()

    const cancelled = guard.confirmLoss('Opening this atlas')
    expect(guard.pendingTitle.value).toBe('Replace the composition')
    expect(guard.pendingMessage.value).toBe('Opening this atlas replaces the composition and its traced zones.')
    guard.answer(false)
    expect(await cancelled).toBe(false)

    const confirmed = guard.confirmLoss('Importing this file')
    useCompositionLossGuard().answer(true)
    expect(await confirmed).toBe(true)
    expect(guard.pendingMessage.value).toBeNull()
  })

  it('asks before leaving the editor and warns before a reload with unwritten changes only, after a last writing', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: defineComponent({ setup: () => useCompositionLossGuard().guardPage(), render: () => null }) },
        { path: '/about', component: defineComponent({ render: () => null }) },
      ],
    })
    await router.push('/')
    mount(defineComponent({ template: '<RouterView />' }), { global: { plugins: [router] } })
    await router.isReady()
    const savedComposition = useSavedCompositionStore()
    const save = vi.spyOn(savedComposition, 'save').mockImplementation(() => {})
    useCompositionEntriesStore().setEntries([ZONE])

    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(unload()).toBe(false)
    expect(save).toHaveBeenLastCalledWith({ leaving: true })

    savedComposition.markChanged()
    expect(unload()).toBe(true)
    save.mockClear()
    const leave = router.push('/about')
    await flushPromises()
    expect(save).toHaveBeenLastCalledWith({ leaving: true })
    expect(useCompositionLossGuard().pendingTitle.value).toBe('Leave the editor')
    expect(useCompositionLossGuard().pendingMessage.value).toBe('The latest changes could not be saved in this browser. Leaving the page loses them.')
    useCompositionLossGuard().answer(false)
    await leave
    expect(router.currentRoute.value.path).toBe('/')
  })
})
