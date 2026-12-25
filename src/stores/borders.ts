import type { BorderRule } from '@/core/atlases/border-rule'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { DEFAULT_BORDER_RULE } from '@/core/atlases/border-rule'

// The rule of the borders of the open composition, de facto control in every atlas but the free world.
// src/stores/composition.ts writes it, and src/stores/geoData.ts gives the countries of the rule to the map
export const useBordersStore = defineStore('borders', () => {
  const rule = ref<BorderRule>(DEFAULT_BORDER_RULE)

  function setRule(value: BorderRule) {
    rule.value = value
  }

  return { rule, setRule }
})
