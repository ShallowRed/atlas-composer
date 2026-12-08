import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useProjectionStore = defineStore('projection', () => {
  const referenceScale = ref<number | undefined>(undefined)

  const canvasDimensions = ref<{ width: number, height: number } | undefined>(undefined)

  return {
    referenceScale,
    canvasDimensions,
  }
})
