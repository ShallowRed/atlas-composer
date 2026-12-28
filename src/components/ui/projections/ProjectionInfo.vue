<script setup lang="ts">
import type { ProjectionDefinition } from '@/core/projections/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

interface Props {
  projection: ProjectionDefinition
  showMetadata?: boolean
  compact?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  showMetadata: false,
  compact: false,
})

const { t } = useI18n()

const preserves = computed(() => {
  return props.projection.capabilities.preserves
    .map(prop => t(`projections.properties.${prop}`))
    .join(', ')
})

const distorts = computed(() => {
  if (!props.projection.capabilities.distorts?.length)
    return null
  return props.projection.capabilities.distorts
    .map(prop => t(`projections.properties.${prop}`))
    .join(', ')
})

const categoryLabel = computed(() => {
  return t(`projections.categories.${props.projection.category}`)
})
</script>

<template>
  <div
    class="projection-info flex flex-col gap-4"
    :class="{ compact }"
  >
    <!-- Header Section -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-base font-semibold">
        {{ t(projection.name) }}
      </h3>
      <div class="badge badge-outline">
        {{ categoryLabel }}
      </div>
    </div>

    <!-- Description -->
    <p
      v-if="projection.description && !compact"
      class="text-sm leading-relaxed text-base-content/80"
    >
      {{ t(projection.description) }}
    </p>

    <!-- Capabilities Section -->
    <div
      v-if="!compact"
      class="flex flex-wrap gap-6"
    >
      <div>
        <div class="font-medium text-sm mb-0.5">
          {{ t('projections.info.preserves') }}
        </div>
        <div class="text-sm text-base-content/70">
          {{ preserves }}
        </div>
      </div>

      <div v-if="distorts">
        <div class="font-medium text-sm mb-0.5">
          {{ t('projections.info.distorts') }}
        </div>
        <div class="text-sm text-base-content/70">
          {{ distorts }}
        </div>
      </div>
    </div>

    <!-- Metadata Footer -->
    <div
      v-if="showMetadata && (projection.creator || projection.year) && !compact"
      class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-base-content/70"
    >
      <span v-if="projection.creator">{{ projection.creator }}</span>
      <span
        v-if="projection.year"
        class="tabular-nums"
      >{{ projection.year }}</span>
    </div>
  </div>
</template>
