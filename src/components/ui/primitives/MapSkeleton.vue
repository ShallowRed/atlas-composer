<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ loading: boolean, label?: string }>()

const { t } = useI18n()
</script>

<template>
  <Transition name="fade">
    <div
      v-if="loading"
      class="absolute inset-0 z-20 bg-base-100"
      role="status"
      :aria-label="label ?? t('actions.loading')"
    >
      <div class="skeleton size-full rounded-none opacity-50" />
    </div>
  </Transition>
</template>
