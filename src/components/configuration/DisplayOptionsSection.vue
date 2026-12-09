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
    class="flex flex-wrap items-center gap-x-4 gap-y-2"
    role="group"
    :aria-label="t('settings.renderingOptions')"
  >
    <div
      class="join"
      role="radiogroup"
      :aria-label="t('basemap.label')"
    >
      <label
        v-for="basemap in basemaps"
        :key="basemap.value"
        class="btn btn-xs join-item font-normal has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
        :class="uiStore.basemap === basemap.value ? 'btn-neutral' : 'btn-soft'"
      >
        <input
          v-model="uiStore.basemap"
          type="radio"
          name="basemap"
          :value="basemap.value"
          class="sr-only"
        >
        <i
          :class="basemap.icon"
          aria-hidden="true"
        />
        {{ basemap.label }}
      </label>
    </div>
    <ToggleControl
      v-model="uiStore.showCompositionBorders"
      :label="t('settings.compositionBorders')"
      size="xs"
    />
    <ToggleControl
      v-model="uiStore.showMapLimits"
      :label="t('settings.mapLimits')"
      size="xs"
    />
    <ToggleControl
      v-model="uiStore.showGraticule"
      :label="t('settings.graticule')"
      size="xs"
    />
  </div>
</template>
