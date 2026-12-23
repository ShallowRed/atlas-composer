<script setup lang="ts">
import type { AxisControl } from '@/core/parameters'
import { computed, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSliderState } from '@/composables/useSliderState'
import { historyShortcut } from '@/core/history'
import { boundDomain, formatValue, parseValue, stepFactor, stepValue, toDomain } from '@/core/parameters'

interface Props {
  id?: string
  label: string
  modelValue: number
  control: AxisControl
  // Bounds set by the axis this one faces, such as the opposite edge of a frame
  limits?: { min?: number, max?: number }
  prefix?: string
  prefixIcon?: string
  // The prefix changes the value when dragged sideways
  scrub?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  id: undefined,
  limits: undefined,
  prefix: undefined,
  prefixIcon: undefined,
  scrub: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: number]
}>()

const { t, locale } = useI18n()
const { setSliderActive, setSliderInactive } = useSliderState()

const control = computed<AxisControl>(() => props.limits
  ? { ...props.control, domain: boundDomain(props.control.domain, props.limits) }
  : props.control)

const draft = ref<string | null>(null)

const formattedValue = computed(() => formatValue(props.modelValue, props.control.format, locale.value))

const display = computed(() => draft.value ?? formattedValue.value)

const valueText = computed(() => props.control.symbol ? `${formattedValue.value} ${props.control.symbol}` : formattedValue.value)

function emitIfChanged(value: number) {
  if (value !== props.modelValue) {
    emit('update:modelValue', value)
  }
}

function commit() {
  if (draft.value === null) {
    return
  }
  const value = parseValue(draft.value, locale.value)
  draft.value = null
  if (value !== null) {
    emitIfChanged(toDomain(value, control.value.domain, control.value.format))
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'PageUp' || event.key === 'PageDown') {
    event.preventDefault()
    draft.value = null
    const direction = (event.key === 'ArrowUp' || event.key === 'PageUp') ? 1 : -1
    const factor = (event.key === 'PageUp' || event.key === 'PageDown') ? 10 : stepFactor(event)
    emitIfChanged(stepValue(props.modelValue, control.value, direction, factor))
  }
  else if (event.key === 'Enter') {
    commit()
  }
  else if (event.key === 'Escape') {
    draft.value = null
    ;(event.target as HTMLInputElement).blur()
  }
  else if (draft.value !== null && historyShortcut(event)) {
    // The browser undoes the typing of a value that is not committed yet
    event.stopPropagation()
  }
}

// Two pixels of drag make one step
const SCRUB_PIXELS_PER_STEP = 2

let scrubStartX = 0
let scrubStartValue = 0
let isScrubbing = false

function onScrubStart(event: PointerEvent) {
  if (!props.scrub || event.button !== 0) {
    return
  }
  event.preventDefault()
  draft.value = null
  ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
  scrubStartX = event.clientX
  scrubStartValue = props.modelValue
  if (!isScrubbing) {
    isScrubbing = true
    setSliderActive()
  }
}

function onScrubMove(event: PointerEvent) {
  if (!isScrubbing || !(event.currentTarget as Element).hasPointerCapture(event.pointerId)) {
    return
  }
  const steps = Math.round((event.clientX - scrubStartX) / SCRUB_PIXELS_PER_STEP)
  let value = scrubStartValue
  for (let index = 0; index < Math.abs(steps); index++) {
    value = stepValue(value, control.value, steps > 0 ? 1 : -1, stepFactor(event))
  }
  emitIfChanged(value)
}

function endScrub(target?: Element | null, pointerId?: number) {
  if (target && pointerId !== undefined && target.hasPointerCapture?.(pointerId)) {
    target.releasePointerCapture(pointerId)
  }
  if (isScrubbing) {
    isScrubbing = false
    setSliderInactive()
  }
}

function onScrubEnd(event: PointerEvent) {
  endScrub(event.currentTarget as Element, event.pointerId)
}

onUnmounted(() => {
  endScrub()
})
</script>

<template>
  <label class="input input-sm w-full gap-1 px-2 tabular-nums">
    <span
      v-if="prefix || prefixIcon"
      class="flex-none select-none text-base-content/70"
      :class="{ 'cursor-ew-resize touch-none': scrub }"
      :title="scrub ? t('parameters.scrubHint') : undefined"
      aria-hidden="true"
      @pointerdown="onScrubStart"
      @pointermove="onScrubMove"
      @pointerup="onScrubEnd"
      @pointercancel="onScrubEnd"
      @lostpointercapture="onScrubEnd"
    >
      <i
        v-if="prefixIcon"
        :class="prefixIcon"
      />
      <template v-else>{{ prefix }}</template>
    </span>
    <input
      :id="id"
      type="text"
      inputmode="decimal"
      role="spinbutton"
      class="min-w-0 grow text-right"
      :aria-label="label"
      :aria-valuenow="modelValue"
      :aria-valuetext="valueText"
      :aria-valuemin="Number.isFinite(control.domain.min) ? control.domain.min : undefined"
      :aria-valuemax="Number.isFinite(control.domain.max) ? control.domain.max : undefined"
      :value="display"
      @input="draft = ($event.target as HTMLInputElement).value"
      @keydown="onKeydown"
      @blur="commit"
      @focus="($event.target as HTMLInputElement).select()"
    >
    <span
      v-if="control.symbol"
      class="flex-none text-base-content/70"
      aria-hidden="true"
    >{{ control.symbol }}</span>
  </label>
</template>
