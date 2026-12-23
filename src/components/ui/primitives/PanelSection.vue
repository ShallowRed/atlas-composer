<script setup lang="ts">
import { useTemplateRef } from 'vue'

defineProps<{ title: string }>()

const heading = useTemplateRef<HTMLHeadingElement>('heading')

defineExpose({ focusTitle: () => heading.value?.focus() })
</script>

<template>
  <section class="flex flex-col gap-3">
    <div class="flex min-h-6 items-center justify-between gap-2">
      <h3
        ref="heading"
        tabindex="-1"
        class="text-sm font-semibold focus:outline-none"
      >
        {{ title }}
      </h3>
      <slot name="action" />
    </div>
    <slot />
  </section>
</template>
