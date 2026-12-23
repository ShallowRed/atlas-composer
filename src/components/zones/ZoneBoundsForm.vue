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

const sides = reactive<Record<'west' | 'east' | 'south' | 'north', number | string | null>>({
  west: null,
  east: null,
  south: null,
  north: null,
})
const fields = [
  { side: 'west', min: -180, max: 180 },
  { side: 'east', min: -180, max: 180 },
  { side: 'south', min: -90, max: 90 },
  { side: 'north', min: -90, max: 90 },
] as const

function isFiniteNumber(value: number | string | null): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

const parsedSides = computed(() => {
  const { west, south, east, north } = sides
  if (!isFiniteNumber(west) || !isFiniteNumber(south) || !isFiniteNumber(east) || !isFiniteNumber(north)) {
    return null
  }
  return { west, south, east, north }
})

// A box whose west is west of its east, large enough once normalized
const box = computed<GeoBounds | null>(() => {
  if (!parsedSides.value) {
    return null
  }
  const { west, south, east, north } = parsedSides.value
  if (west >= east) {
    return null
  }
  const normalized = normalizeBox([[west, south], [east, north]])
  return isZoneLargeEnough(normalized) ? normalized : null
})

const validationError = computed<string | null>(() => {
  if (!parsedSides.value || box.value) {
    return null
  }
  const { west, east } = parsedSides.value
  return west >= east ? t('zones.form.westEastError') : t('zones.form.tooSmallError')
})

function add() {
  if (box.value) {
    emit('add', box.value)
    sides.west = null
    sides.south = null
    sides.east = null
    sides.north = null
  }
}
</script>

<template>
  <form
    :aria-label="t('zones.form.label')"
    @submit.prevent="add"
  >
    <fieldset class="fieldset grid grid-cols-2 gap-2 p-0">
      <legend class="fieldset-legend text-xs font-medium text-base-content/70">
        {{ t('zones.form.label') }}
      </legend>
      <label
        v-for="field in fields"
        :key="field.side"
        class="flex flex-col gap-1"
      >
        <span class="text-xs font-medium text-base-content/70">{{ t(`zones.form.${field.side}`) }}</span>
        <input
          v-model.number="sides[field.side]"
          type="number"
          inputmode="decimal"
          step="any"
          :min="field.min"
          :max="field.max"
          class="input input-sm w-full tabular-nums"
        >
      </label>
      <p
        v-if="validationError"
        role="alert"
        class="col-span-2 text-xs"
      >
        <i
          class="ri-error-warning-line text-error"
          aria-hidden="true"
        />
        {{ validationError }}
      </p>
      <button
        type="submit"
        class="btn btn-sm col-span-2"
        :disabled="disabled || !box"
      >
        {{ t('zones.form.add') }}
      </button>
    </fieldset>
  </form>
</template>
