<script setup lang="ts">
import { useTemplateRef } from 'vue'

defineProps<{ title: string, description?: string }>()

const heading = useTemplateRef<HTMLHeadingElement>('heading')

defineExpose({ focusTitle: () => heading.value?.focus() })
</script>

<template>
  <section
    class="flex flex-col"
    :class="description ? 'gap-3' : 'gap-1.5'"
  >
    <div class="flex flex-col gap-0.5">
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
      <p
        v-if="description"
        class="text-xs text-base-content/70"
      >
        {{ description }}
      </p>
    </div>
    <div class="flex flex-col gap-3">
      <slot />
    </div>
  </section>
</template>
