<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import CompositePreview from '@/components/examples/CompositePreview.vue'
import ExampleFigure from '@/components/examples/ExampleFigure.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { usePresetChoice } from '@/composables/usePresetChoice'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { DEFAULT_ATLAS } from '@/core/atlases/registry'
import { FREE_WORLD_ATLAS_ID } from '@/core/atlases/utils'

const { t } = useI18n()
const { atlasList } = useAtlasList()
const { errorMessage } = useErrorMessage()

const atlases = computed(() => atlasList.value.flatMap(group => group.options))
const shownAtlas = computed(() => atlases.value.find(atlas => atlas.value === DEFAULT_ATLAS))
const { preset, presetId, pageTo } = usePresetChoice(shownAtlas)
const { scene, isLoading, error } = usePresetPreviewSource(presetId)

const FEATURES = [
  { id: 'editor', icon: 'ri-layout-line' },
  { id: 'export', icon: 'ri-download-line' },
  { id: 'libraries', icon: 'ri-code-s-slash-line' },
  { id: 'gis', icon: 'ri-terminal-box-line' },
] as const

const PACKAGES = [
  { id: 'projectionLoader', slug: 'projection-loader' },
  { id: 'presetLibrary', slug: 'preset-library' },
  { id: 'specification', slug: 'specification' },
  { id: 'cli', slug: 'cli' },
  { id: 'projectionCore', slug: 'projection-core' },
] as const
</script>

<template>
  <div class="flex flex-col gap-8">
    <header class="grid items-start gap-8 lg:grid-cols-2">
      <div class="flex max-w-2xl flex-col gap-4">
        <div class="flex flex-col gap-3">
          <h1 class="text-3xl font-bold">
            {{ t('about.title') }}
          </h1>
          <p class="text-lg text-base-content/80">
            {{ t('about.intro') }}
          </p>
        </div>
        <div class="flex flex-wrap gap-3">
          <RouterLink
            to="/"
            class="btn btn-primary"
          >
            {{ t('nav.openApp') }}
            <i
              class="ri-arrow-right-line"
              aria-hidden="true"
            />
          </RouterLink>
          <RouterLink
            to="/examples"
            class="btn"
          >
            <i
              class="ri-gallery-line"
              aria-hidden="true"
            />
            {{ t('nav.examples') }}
          </RouterLink>
          <a
            href="https://github.com/ShallowRed/atlas-composer"
            target="_blank"
            rel="noopener noreferrer"
            class="btn"
          >
            <i
              class="ri-github-line"
              aria-hidden="true"
            />
            GitHub
          </a>
        </div>
      </div>
      <ExampleFigure
        v-if="shownAtlas && preset"
        :error-message="error ? errorMessage(error) : null"
        :loading="isLoading && !scene"
      >
        <template #map>
          <CompositePreview
            v-if="scene"
            :scene="scene"
            :label="t('atlases.preview.compositeLabel', { atlas: shownAtlas.label, layout: preset.name })"
          />
        </template>
        <figcaption class="text-center text-sm">
          <RouterLink
            :to="pageTo"
            class="link"
          >
            {{ t('atlases.explain') }}
          </RouterLink>
        </figcaption>
      </ExampleFigure>
    </header>

    <section class="card card-border bg-base-100">
      <div class="card-body gap-3">
        <div class="flex max-w-2xl flex-col gap-1">
          <h2 class="card-title text-xl">
            {{ t('about.why.title') }}
          </h2>
          <p class="text-base-content/80">
            {{ t('about.why.description') }}
          </p>
        </div>
        <a
          href="https://observablehq.com/@shallowred/atlas-composer"
          target="_blank"
          rel="noopener noreferrer"
          class="link inline-flex items-center gap-2 self-start text-sm"
        >
          <i
            class="ri-line-chart-line"
            aria-hidden="true"
          />
          {{ t('export.observableNotebook') }}
          <i
            class="ri-external-link-line"
            aria-hidden="true"
          />
        </a>
      </div>
    </section>

    <section class="card card-border bg-base-100">
      <div class="card-body gap-2">
        <h2 class="card-title text-xl">
          {{ t('about.features.title') }}
        </h2>
        <ul class="grid gap-6 sm:grid-cols-2">
          <li
            v-for="feature in FEATURES"
            :key="feature.id"
            class="flex gap-3"
          >
            <i
              :class="feature.icon"
              class="text-lg leading-6 text-base-content/70"
              aria-hidden="true"
            />
            <div class="flex flex-col gap-1">
              <h3 class="font-medium">
                {{ t(`about.features.${feature.id}.title`) }}
              </h3>
              <p class="text-sm text-base-content/80">
                {{ t(`about.features.${feature.id}.description`) }}
              </p>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <section class="card card-border bg-base-100">
      <div class="card-body pb-0">
        <h2 class="card-title text-xl">
          {{ t('about.packages.title') }}
        </h2>
      </div>
      <ul class="list -mt-2 px-2 pb-2">
        <li
          v-for="pkg in PACKAGES"
          :key="pkg.id"
          class="list-row items-center"
        >
          <div class="list-col-grow flex flex-col gap-0.5">
            <code class="text-xs font-medium sm:text-sm">@atlas-composer/<wbr>{{ pkg.slug }}</code>
            <p class="text-sm text-base-content/70">
              {{ t(`about.packages.${pkg.id}`) }}
            </p>
          </div>
          <a
            :href="`https://www.npmjs.com/package/@atlas-composer/${pkg.slug}`"
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-ghost btn-sm shrink-0"
            :aria-label="`@atlas-composer/${pkg.slug} (npm)`"
          >
            npm
            <i
              class="ri-external-link-line"
              aria-hidden="true"
            />
          </a>
        </li>
      </ul>
    </section>

    <section class="card card-border bg-base-100">
      <div class="card-body flex-row flex-wrap items-center gap-4">
        <div class="flex min-w-0 flex-1 basis-60 flex-col gap-1">
          <h2 class="card-title text-xl">
            {{ t('about.atlases.title') }}
          </h2>
          <p class="text-sm text-base-content/80">
            {{ t('about.atlases.description', { count: atlases.length }) }}
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <RouterLink
            to="/atlas"
            class="btn"
          >
            <i
              class="ri-earth-line"
              aria-hidden="true"
            />
            {{ t('start.gallery') }}
          </RouterLink>
          <RouterLink
            :to="{ path: '/', query: { atlas: FREE_WORLD_ATLAS_ID } }"
            class="btn"
          >
            {{ t('freeWorld.open') }}
            <i
              class="ri-arrow-right-line"
              aria-hidden="true"
            />
          </RouterLink>
        </div>
      </div>
    </section>
  </div>
</template>
