<script setup lang="ts">
import { breakpointsTailwind, onClickOutside, useBreakpoints } from '@vueuse/core'
import { computed, ref, useId, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ToggleControl from '@/components/ui/forms/ToggleControl.vue'
import { BASEMAP_SOURCES } from '@/core/basemap'
import { useDepartmentsStore } from '@/stores/departments'
import { useUIStore } from '@/stores/ui'

const { t } = useI18n()
const uiStore = useUIStore()
const departmentsStore = useDepartmentsStore()

const BASEMAP_ICONS = { none: 'ri-shape-line', relief: 'ri-landscape-line', imagery: 'ri-earth-line', streets: 'ri-road-map-line' } as const

const basemaps = computed(() => BASEMAP_SOURCES.map(source => ({ value: source, label: t(`basemap.sources.${source}`), icon: BASEMAP_ICONS[source] })))

const isCompact = useBreakpoints(breakpointsTailwind).smaller('lg')
const isLayersOpen = ref(false)
const layersPanelId = `display-layers-${useId()}`
const layersContainer = useTemplateRef<HTMLElement>('layersContainer')
const layersButton = useTemplateRef<HTMLButtonElement>('layersButton')

const layers = computed(() => [
  {
    key: 'outlines',
    label: t('settings.outlines'),
    value: uiStore.drawsOutlines,
    disabled: uiStore.basemap === 'none',
    update: (value: boolean) => { uiStore.showOutlines = value },
  },
  ...(departmentsStore.available
    ? [{
        key: 'departments',
        label: t('settings.departments'),
        value: departmentsStore.shown,
        disabled: false,
        update: departmentsStore.setShown,
      }]
    : []),
  {
    key: 'compositionBorders',
    label: t('settings.compositionBorders'),
    value: uiStore.showCompositionBorders,
    disabled: false,
    update: (value: boolean) => { uiStore.showCompositionBorders = value },
  },
  {
    key: 'mapLimits',
    label: t('settings.mapLimits'),
    value: uiStore.showMapLimits,
    disabled: false,
    update: (value: boolean) => { uiStore.showMapLimits = value },
  },
  {
    key: 'frameLabels',
    label: t('settings.frameLabels'),
    value: uiStore.showFrameLabels,
    disabled: false,
    update: (value: boolean) => { uiStore.showFrameLabels = value },
  },
  {
    key: 'graticule',
    label: t('settings.graticule'),
    value: uiStore.showGraticule,
    disabled: false,
    update: (value: boolean) => { uiStore.showGraticule = value },
  },
])

const activeLayerCount = computed(() => layers.value.filter(layer => layer.value).length)

function closeLayers(returnFocus = false) {
  if (!isLayersOpen.value) {
    return
  }
  isLayersOpen.value = false
  if (returnFocus) {
    layersButton.value?.focus()
  }
}

function toggleLayers() {
  isLayersOpen.value = !isLayersOpen.value
}

function handleLayersKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && isLayersOpen.value) {
    event.preventDefault()
    event.stopPropagation()
    closeLayers(true)
  }
}

function handleLayersFocusOut(event: FocusEvent) {
  const relatedTarget = event.relatedTarget as Node | null
  if (isLayersOpen.value && relatedTarget && layersContainer.value && !layersContainer.value.contains(relatedTarget)) {
    closeLayers(false)
  }
}

onClickOutside(layersContainer, () => closeLayers(false))

watch(isCompact, (compact) => {
  if (!compact) {
    isLayersOpen.value = false
  }
})
</script>

<template>
  <div class="flex min-w-0 max-w-full flex-1 flex-wrap items-center gap-x-4 max-lg:flex-col max-lg:flex-nowrap max-lg:items-stretch max-lg:gap-y-1">
    <div
      class="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2"
      :role="isCompact ? undefined : 'group'"
      :aria-label="isCompact ? undefined : t('settings.renderingOptions')"
    >
      <div
        class="tabs tabs-box tabs-sm w-fit max-w-full flex-nowrap overflow-x-auto"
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
      <template v-if="!isCompact">
        <ToggleControl
          v-for="layer in layers"
          :key="layer.key"
          :model-value="layer.value"
          :label="layer.label"
          :disabled="layer.disabled"
          size="sm"
          @update:model-value="layer.update"
        />
      </template>
    </div>

    <div
      v-if="isCompact"
      class="flex w-full min-w-0 flex-wrap items-center justify-between gap-2"
    >
      <slot />
      <div
        ref="layersContainer"
        class="relative ml-auto shrink-0"
        @keydown="handleLayersKeydown"
        @focusout="handleLayersFocusOut"
      >
        <button
          ref="layersButton"
          type="button"
          class="btn btn-ghost btn-sm gap-1.5 px-2 text-xs font-medium text-base-content"
          :class="{ 'bg-base-200': isLayersOpen }"
          :aria-expanded="isLayersOpen"
          :aria-controls="layersPanelId"
          aria-haspopup="true"
          @click="toggleLayers"
        >
          <i
            class="ri-stack-line text-sm"
            aria-hidden="true"
          />
          <span>{{ t('settings.layers') }}</span>
          <span class="text-base-content/70 tabular-nums">{{ activeLayerCount }}/{{ layers.length }}</span>
        </button>
        <div
          v-if="isLayersOpen"
          :id="layersPanelId"
          class="absolute right-0 bottom-full z-30 mb-1 flex w-max min-w-40 flex-col gap-2 rounded-box border-(length:--border) border-base-300 bg-base-100 p-3 shadow-sm"
          role="group"
          :aria-label="t('settings.layers')"
          tabindex="-1"
        >
          <ToggleControl
            v-for="layer in layers"
            :key="layer.key"
            :model-value="layer.value"
            :label="layer.label"
            :disabled="layer.disabled"
            size="sm"
            @update:model-value="layer.update"
          />
        </div>
      </div>
    </div>
    <slot v-else />
  </div>
</template>
