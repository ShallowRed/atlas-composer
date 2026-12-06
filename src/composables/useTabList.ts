import type { Ref, ShallowRef } from 'vue'
import { nextTick, useId } from 'vue'

// The ids of a list of tabs and its keyboard interaction, the WAI-ARIA tabs pattern with automatic activation
export function useTabList<T extends string>(tabButtons: Readonly<ShallowRef<HTMLButtonElement[] | null>>, ids: Readonly<Ref<readonly T[]>>, active: Readonly<Ref<T>>, select: (id: T) => void) {
  const listId = useId()

  const tabId = (id: T) => `${listId}-tab-${id}`
  const panelId = (id: T) => `${listId}-panel-${id}`

  async function onTabKeydown(event: KeyboardEvent) {
    const tabs = ids.value
    const current = tabs.indexOf(active.value)
    const targets: Record<string, number> = {
      ArrowRight: (current + 1) % tabs.length,
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    const target = tabs[targets[event.key] ?? -1]
    if (!target) {
      return
    }
    event.preventDefault()
    select(target)
    await nextTick()
    tabButtons.value?.find(button => button.id === tabId(target))?.focus()
  }

  return { tabId, panelId, onTabKeydown }
}
