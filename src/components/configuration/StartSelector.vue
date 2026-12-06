<script setup lang="ts">
import { useI18n } from 'vue-i18n'

type StartPoint = 'world' | 'atlas'

const start = defineModel<StartPoint>({ required: true })
const { t } = useI18n()

const options: { value: StartPoint, icon: string }[] = [
  { value: 'atlas', icon: 'ri-book-open-line' },
  { value: 'world', icon: 'ri-earth-line' },
]
</script>

<template>
  <!-- Two buttons whose pressed state gives the starting point: Atlas, pressed from the free world, opens the window of the atlases -->
  <div
    class="join"
    role="group"
    :aria-label="t('start.label')"
  >
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="btn join-item"
      :class="start === option.value ? 'btn-neutral' : 'btn-outline border-base-300'"
      :aria-pressed="start === option.value"
      @click="start = option.value"
    >
      <i
        :class="option.icon"
        aria-hidden="true"
      />
      {{ t(`start.${option.value}`) }}
    </button>
  </div>
</template>
