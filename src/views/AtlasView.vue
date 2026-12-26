<script setup lang="ts">
import type { AtlasId } from '@/types/branded'
import { computed, toRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import AtlasMap from '@/components/atlases/AtlasMap.vue'
import DistanceComparison from '@/components/atlases/DistanceComparison.vue'
import PresetMenu from '@/components/atlases/PresetMenu.vue'
import ScaleComparison from '@/components/atlases/ScaleComparison.vue'
import TerritoryExplanations from '@/components/atlases/TerritoryExplanations.vue'
import TerritoryPresence from '@/components/atlases/TerritoryPresence.vue'
import ExampleFigure from '@/components/examples/ExampleFigure.vue'
import Alert from '@/components/ui/primitives/Alert.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useAtlasPage } from '@/composables/useAtlasPage'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useExplanations } from '@/composables/useExplanations'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { usePresetChoice } from '@/composables/usePresetChoice'
import { OUTLINE_ATTRIBUTION } from '@/core/view'
import { PAGE_PATHS } from '@/router/page-paths'

const props = defineProps<{ atlasId: AtlasId }>()

const { t, locale } = useI18n()
const { localize } = useLocalizedName()
const { errorMessage } = useErrorMessage()
const { atlasList } = useAtlasList()

const atlas = computed(() => atlasList.value.flatMap(group => group.options).find(({ value }) => value === props.atlasId))
const { preset, presetId, presetQuery, editorTo } = usePresetChoice(atlas)
const { scene, measures, reference, references, selectReference, selected, select, compared, outlineOf, groups, zones, nameOf, layoutSource, isLoading, error } = useAtlasPage(toRef(props, 'atlasId'), presetId)

const { explanations, error: explanationsError } = useExplanations(() => props.atlasId)

const mapCard = useTemplateRef('mapCard')

// The map shows the choice: it comes back into view
function selectOnMap(code: string) {
  select(code)
  mapCard.value?.scrollIntoView()
}

const revisionDate = computed(() => preset.value?.revision && new Intl.DateTimeFormat(locale.value, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(preset.value.revision.date)))

const layoutSourceUrl = computed(() => layoutSource.value?.replace(/^d3-composite-projections\//, 'https://github.com/rveciana/d3-composite-projections/blob/master/src/'))
</script>

<template>
  <div
    v-if="atlas"
    class="flex flex-col gap-6"
  >
    <header class="flex flex-col gap-3">
      <RouterLink
        :to="{ path: PAGE_PATHS.atlases, query: { atlas: atlasId, ...presetQuery(presetId) } }"
        class="link link-hover self-start text-sm text-base-content/80"
      >
        <i
          class="ri-arrow-left-line"
          aria-hidden="true"
        />
        {{ t('atlasPage.back') }}
      </RouterLink>
      <div class="flex flex-wrap items-center gap-3">
        <span
          class="text-4xl leading-none"
          aria-hidden="true"
        >{{ atlas.icon }}</span>
        <h1 class="flex-1 text-3xl font-bold">
          {{ atlas.label }}
        </h1>
        <RouterLink
          :to="editorTo"
          class="btn btn-primary"
        >
          {{ t('atlasPage.openInEditor') }}
          <i
            class="ri-arrow-right-line"
            aria-hidden="true"
          />
        </RouterLink>
      </div>
    </header>

    <section
      v-if="preset"
      ref="mapCard"
      class="card card-border bg-base-100"
    >
      <div class="card-body gap-6">
        <PresetMenu
          v-if="atlas.layouts.length > 1"
          :presets="atlas.layouts"
          :selected-id="presetId"
          :query-of="presetQuery"
        />

        <ExampleFigure
          :error-message="error ? errorMessage(error) : null"
          :loading="isLoading && !scene"
        >
          <template #map>
            <AtlasMap
              v-if="scene && measures && reference && selected"
              :scene="scene"
              :measures="measures"
              :label="t('atlases.preview.compositeLabel', { atlas: atlas.label, layout: preset.name })"
              :selected="selected"
              :outline-of="outlineOf"
              :reference="reference"
              :name-of="nameOf"
              @select="select"
            />
          </template>

          <figcaption class="flex max-w-prose flex-col gap-2 text-sm text-base-content/80">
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
          </figcaption>
        </ExampleFigure>
      </div>
    </section>

    <section
      v-if="measures"
      class="card card-border bg-base-100"
    >
      <div class="card-body gap-2">
        <h2 class="card-title text-xl">
          {{ t('atlasPage.territories.title') }}
        </h2>
        <TerritoryPresence
          :groups="groups"
          :zones="zones"
          :selected="selected"
          :name-of="nameOf"
          @select="selectOnMap"
        />
      </div>
    </section>

    <section
      v-if="measures && (explanations.length > 0 || explanationsError)"
      class="card card-border bg-base-100"
    >
      <div class="card-body gap-5">
        <h2 class="card-title text-xl">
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
        <TerritoryExplanations
          v-else
          :explanations="explanations"
          :name-of="nameOf"
        />
      </div>
    </section>

    <section
      v-if="reference && compared.length > 0"
      class="card card-border bg-base-100"
    >
      <div class="card-body gap-6">
        <div class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <h2 class="card-title text-xl">
              {{ t('atlasPage.comparison.title') }}
            </h2>
            <label class="flex max-w-full items-center gap-2 text-sm">
              {{ t('atlasPage.measures.reference') }}
              <select
                class="select select-sm w-auto min-w-0 shrink"
                :value="reference.code"
                @change="selectReference(($event.target as HTMLSelectElement).value)"
              >
                <option
                  v-for="territory in references"
                  :key="territory.code"
                  :value="territory.code"
                >{{ nameOf(territory.code) }}</option>
              </select>
            </label>
          </div>
          <ScaleComparison
            :territories="compared"
            :outline-of="outlineOf"
            :reference="reference"
            :selected="selected"
            :name-of="nameOf"
            @select="select"
          />
        </div>
        <DistanceComparison
          :territories="compared"
          :reference="reference"
          :selected="selected"
          :name-of="nameOf"
          @select="select"
        />
      </div>
    </section>

    <section
      v-if="preset"
      class="card card-border bg-base-100"
    >
      <div class="card-body gap-2">
        <h2 class="card-title text-xl">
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
      </div>
    </section>
  </div>
</template>
