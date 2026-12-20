<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import FreeWorldEntry from '@/components/configuration/FreeWorldEntry.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { DEFAULT_ATLAS } from '@/core/atlases/registry'

const { t } = useI18n()
const route = useRoute()
const { atlasList } = useAtlasList()

const atlases = computed(() => atlasList.value.flatMap(group => group.options))
const chosenAtlas = computed(() =>
  atlases.value.find(atlas => atlas.value === route.query.atlas)
  ?? atlases.value.find(atlas => atlas.value === DEFAULT_ATLAS)
  ?? atlases.value[0],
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
        <div class="card-body flex-row flex-wrap items-center gap-3">
          <span
            class="text-4xl leading-none"
            aria-hidden="true"
          >{{ chosenAtlas.icon }}</span>
          <h2 class="card-title flex-1 text-2xl">
            {{ chosenAtlas.label }}
          </h2>
          <RouterLink
            :to="{ path: '/', query: { atlas: chosenAtlas.value } }"
            class="btn btn-primary"
          >
            {{ t('atlases.open') }}
            <i
              class="ri-arrow-right-line"
              aria-hidden="true"
            />
          </RouterLink>
        </div>
        <ul class="list px-2 pb-2">
          <li
            v-for="layout in chosenAtlas.layouts"
            :key="layout.id"
            class="list-row"
          >
            <div class="list-col-grow flex flex-col gap-1">
              <div class="flex flex-wrap items-center gap-2">
                <p class="font-medium">
                  {{ layout.name }}
                </p>
                <code class="badge badge-sm badge-ghost font-mono">{{ layout.id }}</code>
              </div>
              <p
                v-if="layout.description"
                class="text-sm text-base-content/70"
              >
                {{ layout.description }}
              </p>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
