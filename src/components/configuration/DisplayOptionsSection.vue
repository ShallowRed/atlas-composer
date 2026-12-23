<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ToggleControl from '@/components/ui/forms/ToggleControl.vue'
import { BASEMAP_SOURCES } from '@/core/basemap'
import { useUIStore } from '@/stores/ui'

const { t } = useI18n()
const uiStore = useUIStore()

const BASEMAP_ICONS = { none: 'ri-shape-line', relief: 'ri-landscape-line', imagery: 'ri-earth-line', streets: 'ri-road-map-line' } as const

const basemaps = computed(() => BASEMAP_SOURCES.map(source => ({ value: source, label: t(`basemap.sources.${source}`), icon: BASEMAP_ICONS[source] })))
</script>

<template>
  <div
    class="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2"
    role="group"
    :aria-label="t('settings.renderingOptions')"
  >
    <div
      class="tabs tabs-box tabs-sm max-w-full flex-nowrap overflow-x-auto"
      role="radiogroup"
      :aria-label="t('basemap.label')"
    >
      <label
        v-for="basemap in basemaps"
        :key="basemap.value"
        class="tab flex-nowrap whitespace-nowrap max-sm:px-2"
      >
        <input
          v-model="uiStore.basemap"
          type="radio"
          name="basemap"
          :value="basemap.value"
        >
        <i
          class="max-sm:hidden"
          :class="basemap.icon"
          aria-hidden="true"
        />
        {{ basemap.label }}
      </label>
    </div>
    <!-- Without a basemap, the outlines always show -->
    <ToggleControl
      :model-value="uiStore.showOutlines || uiStore.basemap === 'none'"
      :label="t('settings.outlines')"
      :disabled="uiStore.basemap === 'none'"
      size="sm"
      @update:model-value="uiStore.showOutlines = $event"
    />
    <ToggleControl
      v-model="uiStore.showCompositionBorders"
      :label="t('settings.compositionBorders')"
      size="sm"
    />
    <ToggleControl
      v-model="uiStore.showMapLimits"
      :label="t('settings.mapLimits')"
      size="sm"
    />
    <ToggleControl
      v-model="uiStore.showGraticule"
      :label="t('settings.graticule')"
      size="sm"
    />
  </div>
</template>
