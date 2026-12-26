<script setup lang="ts">
import type { AtlasPreviewMode } from '@/composables/useAtlasPreview'
import { computed, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import GlobeFootprintMap from '@/components/atlases/GlobeFootprintMap.vue'
import PresetMenu from '@/components/atlases/PresetMenu.vue'
import FreeWorldEntry from '@/components/configuration/FreeWorldEntry.vue'
import CompositePreview from '@/components/examples/CompositePreview.vue'
import ExampleFigure from '@/components/examples/ExampleFigure.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useAtlasPreview } from '@/composables/useAtlasPreview'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { usePresetChoice } from '@/composables/usePresetChoice'
import { useTabList } from '@/composables/useTabList'
import { DEFAULT_ATLAS } from '@/core/atlases/registry'

const PREVIEW_MODES: readonly AtlasPreviewMode[] = ['composite', 'footprint']

const { t } = useI18n()
const route = useRoute()
const { atlasList } = useAtlasList()
const { errorMessage } = useErrorMessage()

const atlases = computed(() => atlasList.value.flatMap(group => group.options))
const chosenAtlas = computed(() =>
  atlases.value.find(atlas => atlas.value === route.query.atlas)
  ?? atlases.value.find(atlas => atlas.value === DEFAULT_ATLAS)
  ?? atlases.value[0],
)

const { preset: selectedPreset, presetId: selectedPresetId, presetQuery, editorTo, pageTo } = usePresetChoice(chosenAtlas)

const mode = ref<AtlasPreviewMode>('composite')
const { tabId, panelId, onTabKeydown } = useTabList(
  useTemplateRef<HTMLButtonElement[]>('modeTabs'),
  computed(() => PREVIEW_MODES),
  mode,
  (nextMode) => { mode.value = nextMode },
)

const {
  compositeScene,
  footprintScene,
  isLoading,
  error,
  canRetryFootprint,
  retryFootprint,
} = useAtlasPreview(selectedPresetId, mode)

const previewLoading = computed(() =>
  isLoading.value && (mode.value === 'composite' ? !compositeScene.value : !footprintScene.value),
)
</script>

<template>
  <div class="flex flex-col gap-8">
    <header class="flex max-w-2xl flex-col gap-3">
      <h1 class="text-3xl font-bold">
        {{ t('nav.atlases') }}
      </h1>
      <p class="text-lg text-base-content/80">
        {{ t('atlases.intro', { count: atlases.length }) }}
      </p>
    </header>

    <FreeWorldEntry />

    <div class="grid gap-6 md:grid-cols-[16rem_minmax(0,1fr)]">
      <nav
        class="card card-border self-start bg-base-100"
        :aria-label="t('nav.atlases')"
      >
        <ul class="menu w-full">
          <template
            v-for="group in atlasList"
            :key="group.id"
          >
            <li class="menu-title">
              <h2>{{ group.label }}</h2>
            </li>
            <li
              v-for="atlas in group.options"
              :key="atlas.value"
            >
              <RouterLink
                :to="{ query: { atlas: atlas.value } }"
                replace
                :aria-current="chosenAtlas?.value === atlas.value ? 'page' : undefined"
              >
                <span aria-hidden="true">{{ atlas.icon }}</span>
                {{ atlas.label }}
              </RouterLink>
            </li>
          </template>
        </ul>
      </nav>

      <section
        v-if="chosenAtlas"
        class="card card-border self-start bg-base-100"
      >
        <div class="card-body gap-6">
          <div class="flex flex-wrap items-center gap-3">
            <span
              class="text-4xl leading-none"
              aria-hidden="true"
            >{{ chosenAtlas.icon }}</span>
            <h2 class="card-title flex-1 text-2xl">
              {{ chosenAtlas.label }}
            </h2>
            <RouterLink
              :to="editorTo"
              class="btn btn-primary"
            >
              {{ t('atlases.open') }}
              <i
                class="ri-arrow-right-line"
                aria-hidden="true"
              />
            </RouterLink>
          </div>

          <PresetMenu
            v-if="chosenAtlas.layouts.length > 1"
            :presets="chosenAtlas.layouts"
            :selected-id="selectedPresetId"
            :query-of="id => ({ atlas: chosenAtlas?.value, ...presetQuery(id) })"
          />

          <ExampleFigure
            :error-message="error ? errorMessage(error) : null"
            :loading="previewLoading"
          >
            <template #controls>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  :aria-label="t('atlases.preview.modeLabel')"
                  class="tabs tabs-box tabs-sm"
                >
                  <button
                    v-for="item in PREVIEW_MODES"
                    :id="tabId(item)"
                    ref="modeTabs"
                    :key="item"
                    type="button"
                    role="tab"
                    class="tab whitespace-nowrap"
                    :aria-selected="mode === item"
                    :aria-controls="panelId(item)"
                    :tabindex="mode === item ? 0 : -1"
                    @click="mode = item"
                    @keydown="onTabKeydown"
                  >
                    {{ t(`atlases.preview.${item}`) }}
                  </button>
                </div>
              </div>
            </template>

            <template #map>
              <div
                :id="panelId(mode)"
                role="tabpanel"
                :aria-labelledby="tabId(mode)"
              >
                <CompositePreview
                  v-if="mode === 'composite' && compositeScene"
                  :scene="compositeScene"
                  :label="t('atlases.preview.compositeLabel', { atlas: chosenAtlas.label, layout: selectedPreset?.name ?? '' })"
                />
                <GlobeFootprintMap
                  v-else-if="mode === 'footprint' && footprintScene"
                  :scene="footprintScene"
                  :label="t('atlases.preview.footprintLabel', { atlas: chosenAtlas.label })"
                />
              </div>
            </template>

            <div v-if="canRetryFootprint">
              <button
                type="button"
                class="btn btn-sm"
                @click="retryFootprint"
              >
                {{ t('atlases.preview.retry') }}
              </button>
            </div>

            <figcaption
              v-if="selectedPreset"
              class="flex max-w-prose flex-col items-start gap-2 text-sm text-base-content/70"
            >
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium text-base-content">{{ selectedPreset.name }}</span>
                <code class="badge badge-sm badge-ghost font-mono">{{ selectedPreset.id }}</code>
              </div>
              <p v-if="selectedPreset.description">
                {{ selectedPreset.description }}
              </p>
              <RouterLink
                :to="pageTo"
                class="link"
              >
                {{ t('atlases.explain') }}
              </RouterLink>
            </figcaption>
          </ExampleFigure>
        </div>
      </section>
    </div>
  </div>
</template>
