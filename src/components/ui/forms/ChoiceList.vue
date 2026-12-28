<script setup lang="ts" generic="T extends string">
import { useId } from 'vue'

defineProps<{
  label: string
  options: readonly { id: T, label: string }[]
}>()

const selected = defineModel<T>()
const name = useId()
</script>

<template>
  <fieldset class="flex min-w-0 flex-col">
    <legend class="pb-1 text-xs font-semibold">
      {{ label }}
    </legend>
    <label
      v-for="option in options"
      :key="option.id"
      class="flex cursor-pointer items-start gap-2.5 py-1.5 text-sm max-lg:py-3"
      :class="{ 'font-medium': option.id === selected }"
    >
      <input
        v-model="selected"
        type="radio"
        class="radio radio-primary radio-sm shrink-0"
        :name="name"
        :value="option.id"
      >
      {{ option.label }}
    </label>
  </fieldset>
</template>
