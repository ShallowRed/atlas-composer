<script setup lang="ts">
import { useTemplateRef } from 'vue'
import ScrollableContent from '@/components/ui/layout/ScrollableContent.vue'

defineProps<{ title?: string }>()

const heading = useTemplateRef<HTMLHeadingElement>('heading')

defineExpose({ focusTitle: () => heading.value?.focus() })
</script>

<template>
  <div
    class="card card-sm bg-base-100 card-border border-base-300"
  >
    <div class="card-body pb-6 max-lg:p-2">
      <h2
        v-if="title"
        ref="heading"
        tabindex="-1"
        class="card-title px-2 mb-4 min-h-10 max-lg:mb-2 max-lg:px-0"
      >
        {{ title }}
        <div class="ml-auto">
          <slot name="actions" />
        </div>
      </h2>
      <ScrollableContent
        show-gradient
        gradient-color="var(--color-base-100)"
      >
        <div class="px-2 h-full max-lg:px-0">
          <slot />
        </div>
      </ScrollableContent>
      <div
        v-if="$slots.footer"
        class="px-2 pt-4 max-lg:px-0"
      >
        <slot name="footer" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.card-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
</style>
