<script setup lang="ts">
import type { GeoBounds } from '@atlas-composer/specification'
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { isZoneLargeEnough, normalizeBox } from '@/core/zones'

defineProps<{
  disabled: boolean
}>()

const emit = defineEmits<{
  add: [box: GeoBounds]
}>()

const { t } = useI18n()

const sides = reactive<{ west: number | null, south: number | null, east: number | null, north: number | null }>({ west: null, south: null, east: null, north: null })
const fields = [
  { side: 'west', min: -180, max: 180 },
  { side: 'south', min: -90, max: 90 },
  { side: 'east', min: -180, max: 180 },
  { side: 'north', min: -90, max: 90 },
] as const

// A box whose west is west of its east, large enough once normalized
const box = computed<GeoBounds | null>(() => {
  const { west, south, east, north } = sides
  if (west === null || south === null || east === null || north === null || west >= east) {
    return null
  }
  const normalized = normalizeBox([[west, south], [east, north]])
  return isZoneLargeEnough(normalized) ? normalized : null
})

function add() {
  if (box.value) {
    emit('add', box.value)
  }
}
</script>

<template>
  <form
    class="grid grid-cols-2 gap-2"
    :aria-label="t('zones.form.label')"
    @submit.prevent="add"
  >
    <label
      v-for="field in fields"
      :key="field.side"
      class="flex flex-col gap-1"
    >
      <span class="text-xs font-medium text-base-content/70">{{ t(`zones.form.${field.side}`) }}</span>
      <input
        v-model.number="sides[field.side]"
        type="number"
        step="any"
        :min="field.min"
        :max="field.max"
        class="input input-sm w-full"
      >
    </label>
    <button
      type="submit"
      class="btn btn-sm col-span-2"
      :disabled="disabled || !box"
    >
      {{ t('zones.form.add') }}
    </button>
  </form>
</template>
