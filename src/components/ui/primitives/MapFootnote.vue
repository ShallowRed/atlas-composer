<script setup lang="ts">
import { breakpointsTailwind, onClickOutside, useBreakpoints } from '@vueuse/core'
import { useTemplateRef } from 'vue'

// One line under a map, which opens to a longer text
defineProps<{ summary: string }>()

const details = useTemplateRef<HTMLDetailsElement>('details')
const summaryElement = useTemplateRef<HTMLElement>('summaryElement')

function close(returnFocus = false) {
  if (details.value?.open) {
    details.value.open = false
    if (returnFocus) {
      summaryElement.value?.focus()
    }
  }
}

// Below lg, the text pushes down what follows it: closing it on a tap elsewhere would move what the person taps
const isOverMap = useBreakpoints(breakpointsTailwind).greaterOrEqual('lg')
onClickOutside(details, () => {
  if (isOverMap.value) {
    close()
  }
})
</script>

<template>
  <details
    ref="details"
    class="min-w-0 max-lg:flex-1 max-lg:basis-0 max-lg:open:basis-full lg:w-full"
    @keydown.escape.stop="close(true)"
  >
    <summary
      ref="summaryElement"
      class="flex min-w-0 max-w-full cursor-pointer list-none items-center gap-1 rounded-field hover:text-base-content lg:ml-auto lg:w-fit [&::-webkit-details-marker]:hidden"
    >
      <span class="truncate">{{ summary }}</span>
      <i
        class="ri-information-line shrink-0"
        aria-hidden="true"
      />
    </summary>
    <!-- Over the map from lg, where the panel has a fixed height; below lg, under its line, with a bounded height that leaves room for the settings under the sticky map and cuts a line in half, as a sign that the text scrolls -->
    <p class="lg:absolute lg:inset-x-0 lg:bottom-full lg:z-10 lg:mb-1 lg:rounded-field lg:border-(length:--border) lg:border-base-300 lg:bg-base-100 lg:px-2 lg:py-1 lg:text-left lg:text-base-content lg:shadow-sm max-lg:my-1 max-lg:max-h-26 max-lg:overflow-y-auto text-xs">
      <slot />
    </p>
  </details>
</template>
