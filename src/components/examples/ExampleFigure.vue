<script setup lang="ts">
import { toRef } from 'vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import MapSkeleton from '@/components/ui/primitives/MapSkeleton.vue'
import { useLoadingCover } from '@/composables/useLoadingCover'

const props = defineProps<{ errorMessage: string | null, loading: boolean }>()

const isCovered = useLoadingCover(toRef(props, 'loading'))
</script>

<template>
  <!-- daisyUI clips the first and the last figure of a card, which would cut the focus ring of its controls -->
  <figure
    class="relative grid min-w-0 content-start items-start justify-stretch gap-x-8 gap-y-5 overflow-visible"
    :class="{ 'xl:grid-cols-[minmax(0,1fr)_15rem]': $slots.controls }"
  >
    <div class="flex min-w-0 flex-col gap-3">
      <Alert
        v-if="errorMessage"
        type="error"
        size="sm"
        role="alert"
      >
        {{ errorMessage }}
      </Alert>
      <div
        v-else
        class="relative not-has-[svg]:aspect-[3/2]"
      >
        <slot name="map" />
        <MapSkeleton :loading="isCovered" />
      </div>
    </div>
    <div
      v-if="$slots.controls"
      class="grid min-w-0 items-start gap-6 sm:grid-cols-2 xl:row-span-2 xl:grid-cols-1"
    >
      <slot name="controls" />
    </div>
    <div class="flex min-w-0 flex-col gap-4">
      <slot />
    </div>
  </figure>
</template>
