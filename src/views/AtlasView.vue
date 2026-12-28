<script setup lang="ts">
import type { AtlasId } from '@/types/branded'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'
import AtlasMenu from '@/components/atlases/AtlasMenu.vue'
import AtlasViews from '@/components/atlases/AtlasViews.vue'
import TerritoryExplanations from '@/components/atlases/TerritoryExplanations.vue'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useExplanations } from '@/composables/useExplanations'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { usePresetChoice } from '@/composables/usePresetChoice'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { OUTLINE_ATTRIBUTION } from '@/core/view'

const props = defineProps<{ atlasId: AtlasId }>()

const { t, locale } = useI18n()
const { localize } = useLocalizedName()
const { errorMessage } = useErrorMessage()
const { atlasList } = useAtlasList()

const atlas = computed(() => atlasList.value.flatMap(group => group.options).find(({ value }) => value === props.atlasId))
const { preset, presetId, presetQuery, editorTo } = usePresetChoice(atlas)
const { source: loadedSource, localizedLabels, isLoading, error } = usePresetPreviewSource(presetId)
// While another atlas loads, the page keeps nothing of the previous one
const source = computed(() => loadedSource.value?.config.metadata?.atlasId === props.atlasId ? loadedSource.value : null)
const nameOf = (code: string) => localizedLabels.value.get(code) ?? code

const router = useRouter()
const presetOptions = computed(() => (atlas.value?.layouts ?? []).map(({ id, name }) => ({ value: id as string, label: name })))
const openPreset = (id: string) => void router.replace({ query: presetQuery(id) })

const { explanations, error: explanationsError } = useExplanations(() => props.atlasId)
// The names of the territories come with the map
const statements = computed(() => isLoading.value && !source.value
  ? []
  : explanations.value.map(explanation => ({
      explanation,
      name: explanation.place ? localize(explanation.place) : (explanation.territories ?? []).map(nameOf).join(', '),
    })))

const revisionDate = computed(() => preset.value?.revision && new Intl.DateTimeFormat(locale.value, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(preset.value.revision.date)))

// The file of another library that the layout comes from, such as d3-composite-projections/conicConformalEurope.js
const layoutSource = computed(() => {
  const layout = source.value?.config.metadata?.source
  return typeof layout === 'string' ? layout : undefined
})
const layoutSourceUrl = computed(() => layoutSource.value?.replace(/^d3-composite-projections\//, 'https://github.com/rveciana/d3-composite-projections/blob/master/src/'))
</script>

<template>
  <div
    v-if="atlas && preset"
    class="flex flex-col gap-10"
  >
    <div class="flex flex-col gap-3">
      <header class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AtlasMenu
          :atlas-id="atlasId"
          :label="atlas.label"
        />
        <DropdownControl
          v-if="presetOptions.length > 1"
          :model-value="preset.id"
          :label="t('atlases.layout')"
          :options="presetOptions"
          hide-label
          class="w-80 max-w-full max-sm:order-1 max-sm:w-full"
          @change="openPreset"
        />
        <RouterLink
          :to="editorTo"
          class="btn btn-primary ml-auto"
        >
          {{ t('atlasPage.openInEditor') }}
          <i
            class="ri-arrow-right-line"
            aria-hidden="true"
          />
        </RouterLink>
      </header>

      <Alert
        v-if="error"
        type="error"
        size="sm"
        role="alert"
      >
        {{ errorMessage(error) }}
      </Alert>
      <AtlasViews
        v-else
        :key="atlasId"
        :source="source"
        :loading="isLoading"
        :label="t('atlases.preview.compositeLabel', { atlas: atlas.label, layout: preset.name })"
        :name-of="nameOf"
      />
    </div>

    <section
      v-if="statements.length > 0 || explanationsError"
      class="flex flex-col gap-4"
    >
      <h2 class="text-xl font-semibold">
        {{ t('atlasPage.explanations.title') }}
      </h2>
      <Alert
        v-if="explanationsError"
        type="error"
        size="sm"
        role="alert"
      >
        {{ errorMessage(explanationsError) }}
      </Alert>
      <div class="grid gap-x-10 gap-y-7 md:grid-cols-2 xl:grid-cols-3">
        <div
          v-for="{ name, explanation } in statements"
          :key="localize(explanation.text)"
          class="flex min-w-0 flex-col gap-1"
        >
          <h3 class="font-semibold">
            {{ name }}
          </h3>
          <TerritoryExplanations :explanation="explanation" />
        </div>
      </div>
    </section>

    <section
      v-if="preset.description || preset.notes.length > 0"
      class="flex max-w-prose flex-col gap-2"
    >
      <h2 class="text-xl font-semibold">
        {{ t('atlasPage.thisMap.title') }}
      </h2>
      <p v-if="preset.description">
        {{ preset.description }}
      </p>
      <ul
        v-if="preset.notes.length > 0"
        class="flex list-disc flex-col gap-1 pl-5"
      >
        <li
          v-for="note in preset.notes"
          :key="note"
        >
          {{ note }}
        </li>
      </ul>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="text-xl font-semibold">
        {{ t('atlasPage.origin.title') }}
      </h2>
      <dl class="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_minmax(0,1fr)] [&_dd]:mb-2 sm:[&_dd]:mb-0 [&_dt]:text-base-content/70">
        <template v-if="layoutSource">
          <dt>{{ t('atlasPage.origin.layout') }}</dt>
          <dd class="min-w-0">
            <a
              :href="layoutSourceUrl"
              class="link break-words"
            >{{ layoutSource }}</a>
          </dd>
        </template>
        <template v-if="preset.revision">
          <dt>{{ t('atlasPage.origin.revision') }}</dt>
          <dd>
            {{ revisionDate }}<template v-if="preset.revision.reason">
              <br>{{ localize(preset.revision.reason) }}
            </template>
          </dd>
        </template>
        <dt>{{ t('atlasPage.origin.outlines') }}</dt>
        <dd class="min-w-0 break-words">
          {{ OUTLINE_ATTRIBUTION }}
        </dd>
        <dt>{{ t('atlasPage.origin.file') }}</dt>
        <dd class="min-w-0">
          <code class="font-mono break-words">@atlas-composer/preset-library/{{ atlasId }}/{{ preset.id }}</code>
        </dd>
      </dl>
    </section>
  </div>
</template>
