<script setup lang="ts">
import type { ProjectionDefinition } from '@/core/projections/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { getCategoryIcon } from '@/utils/projection-icons'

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

const categoryIcon = computed(() => getCategoryIcon(props.projection.category))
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
      <div class="badge badge-outline gap-1.5">
        <i
          :class="categoryIcon"
          aria-hidden="true"
        />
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
      <div class="flex items-start gap-2.5">
        <i
          class="ri-check-line text-success text-base shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div class="flex-1">
          <div class="font-medium text-sm mb-0.5">
            {{ t('projections.info.preserves') }}
          </div>
          <div class="text-sm text-base-content/70">
            {{ preserves }}
          </div>
        </div>
      </div>

      <div
        v-if="distorts"
        class="flex items-start gap-2.5"
      >
        <i
          class="ri-close-line text-error text-base shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div class="flex-1">
          <div class="font-medium text-sm mb-0.5">
            {{ t('projections.info.distorts') }}
          </div>
          <div class="text-sm text-base-content/70">
            {{ distorts }}
          </div>
        </div>
      </div>
    </div>

    <!-- Metadata Footer -->
    <div
      v-if="showMetadata && (projection.creator || projection.year) && !compact"
      class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-base-content/70"
    >
      <div
        v-if="projection.creator"
        class="flex items-center gap-2"
      >
        <i
          class="ri-user-line"
          aria-hidden="true"
        />
        <span>{{ projection.creator }}</span>
      </div>
      <div
        v-if="projection.year"
        class="flex items-center gap-2 tabular-nums"
      >
        <i
          class="ri-calendar-line"
          aria-hidden="true"
        />
        <span>{{ projection.year }}</span>
      </div>
    </div>
  </div>
</template>
