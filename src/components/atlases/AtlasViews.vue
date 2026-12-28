<script setup lang="ts">
import type { AtlasViewId } from '@/core/atlas-views'
import type { PresetPreviewSource } from '@/stores/examples'
import { shallowRef, toRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import AtlasStage from '@/components/atlases/AtlasStage.vue'
import MapSkeleton from '@/components/ui/primitives/MapSkeleton.vue'
import { useLoadingCover } from '@/composables/useLoadingCover'
import { ATLAS_VIEWS } from '@/core/atlas-views'

const props = defineProps<{
  source: PresetPreviewSource | null
  loading: boolean
  label: string
  nameOf: (code: string) => string
}>()

const { t } = useI18n()

const view = shallowRef<AtlasViewId>('map')
const viewName = useId()
const isCovered = useLoadingCover(toRef(props, 'loading'))
</script>

<template>
  <div class="card card-border overflow-clip bg-base-100">
    <fieldset class="flex flex-wrap gap-x-7 px-5 pt-3.5 pb-2 max-sm:order-3 max-sm:flex-col max-sm:px-4 max-sm:pt-1 max-sm:pb-3">
      <legend class="sr-only">
        {{ t('atlasPage.views.label') }}
      </legend>
      <label
        v-for="id in ATLAS_VIEWS"
        :key="id"
        class="flex min-h-8 cursor-pointer items-center gap-2.5 max-sm:min-h-11"
        :class="{ 'font-medium': id === view }"
      >
        <input
          v-model="view"
          type="radio"
          class="radio radio-primary radio-sm"
          :name="viewName"
          :value="id"
        >
        {{ t(`atlasPage.views.${id}`) }}
      </label>
    </fieldset>
    <div class="relative h-[clamp(22rem,calc(100svh-17rem),45rem)] max-sm:h-[46svh]">
      <AtlasStage
        v-if="source"
        :source="source"
        :view="view"
        :label="label"
        :name-of="nameOf"
      />
      <MapSkeleton :loading="isCovered" />
    </div>
  </div>
</template>
