<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Alert from '@/components/ui/primitives/Alert.vue'

defineProps<{ errorMessage: string | null, loading: boolean }>()

const { t } = useI18n()
</script>

<template>
  <!-- daisyUI clips the first and the last figure of a card, which would cut the focus ring of its controls -->
  <figure class="relative flex min-w-0 flex-col items-stretch gap-3 overflow-visible">
    <slot name="controls" />
    <Alert
      v-if="errorMessage"
      type="error"
      size="sm"
      role="alert"
    >
      {{ errorMessage }}
    </Alert>
    <div
      v-else-if="loading"
      class="aspect-[3/2] rounded-box bg-base-200"
      :aria-label="t('actions.loading')"
    />
    <slot
      v-else
      name="map"
    />
    <slot />
  </figure>
</template>
