<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import TerritorySetManager from '@/components/ui/parameters/TerritorySetManager.vue'

const { t } = useI18n()
</script>

<template>
  <div class="collapse collapse-arrow border-y rounded-none border-base-300">
    <input type="checkbox">
    <div class="collapse-title text-sm font-semibold pl-0">
      <span class="flex items-center gap-2">
        <i class="ri-map-pin-range-line" />
        <span>{{ t('mode.select') }}</span>
      </span>
    </div>
    <div class="collapse-content px-0">
      <TerritorySetManager />
    </div>
  </div>
</template>
