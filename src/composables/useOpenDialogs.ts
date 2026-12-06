import { createGlobalState } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

// The open modal dialogs, the last one on top. The browser makes the page around the top one inert, the notifications included unless they are inside it
export const useOpenDialogs = createGlobalState(() => {
  const dialogs = shallowRef<HTMLDialogElement[]>([])

  return {
    topDialog: computed(() => dialogs.value.at(-1) ?? null),
    addDialog: (dialog: HTMLDialogElement) => {
      dialogs.value = [...dialogs.value, dialog]
    },
    removeDialog: (dialog: HTMLDialogElement) => {
      dialogs.value = dialogs.value.filter(other => other !== dialog)
    },
  }
})
