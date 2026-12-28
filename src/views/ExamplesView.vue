<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CompositionDemo from '@/components/examples/CompositionDemo.vue'
import ExampleChoroplethMap from '@/components/examples/ExampleChoroplethMap.vue'
import ExampleCodeTabs from '@/components/examples/ExampleCodeTabs.vue'
import ExampleSources from '@/components/examples/ExampleSources.vue'
import ProjPipelineInspector from '@/components/examples/ProjPipelineInspector.vue'
import SectionLinks from '@/components/ui/layout/SectionLinks.vue'
import SidebarLayout from '@/components/ui/layout/SidebarLayout.vue'
import { useActiveSection } from '@/composables/useActiveSection'
import { COMPOSITION_SOURCES, EXAMPLES } from '@/core/examples'

const { t } = useI18n()

const SECTION_IDS = ['composition', ...EXAMPLES.map(({ id }) => id), 'proj', 'code']
const sections = computed(() => SECTION_IDS.map(id => ({ id, label: t(`examples.${id}.nav`) })))
const active = useActiveSection(SECTION_IDS)
</script>

<template>
  <SidebarLayout
    :label="t('examples.title')"
    :current="sections.find(({ id }) => id === active)?.label ?? ''"
  >
    <template #nav>
      <ul class="menu w-full">
        <SectionLinks
          :sections="sections"
          :active="active"
        />
      </ul>
    </template>
    <div class="flex flex-col gap-8">
      <header class="flex max-w-2xl flex-col gap-3">
        <h1 class="text-3xl font-bold">
          {{ t('examples.title') }}
        </h1>
        <p class="text-lg text-base-content/80">
          {{ t('examples.intro') }}
        </p>
      </header>

      <section
        id="composition"
        class="page-section card card-border bg-base-100"
      >
        <div class="card-body gap-5">
          <div class="flex max-w-2xl flex-col gap-1">
            <h2 class="card-title text-xl">
              {{ t('examples.composition.title') }}
            </h2>
            <p class="text-sm text-base-content/80">
              {{ t('examples.composition.description') }}
            </p>
          </div>
          <CompositionDemo />
          <ExampleSources :sources="COMPOSITION_SOURCES" />
        </div>
      </section>

      <section
        v-for="example in EXAMPLES"
        :id="example.id"
        :key="example.id"
        class="page-section card card-border bg-base-100"
      >
        <div class="card-body gap-5">
          <div class="flex flex-col gap-1">
            <h2 class="card-title text-xl">
              {{ t(`examples.${example.id}.title`) }}
            </h2>
            <p class="text-sm text-base-content/80">
              {{ t(`examples.${example.id}.description`) }}
            </p>
          </div>
          <ExampleChoroplethMap :example="example" />
          <ExampleSources :sources="example.sources" />
        </div>
      </section>

      <section
        id="proj"
        class="page-section card card-border bg-base-100"
      >
        <div class="card-body gap-5">
          <div class="flex max-w-2xl flex-col gap-1">
            <h2 class="card-title text-xl">
              {{ t('examples.proj.title') }}
            </h2>
            <p class="text-sm text-base-content/80">
              {{ t('examples.proj.description') }}
            </p>
          </div>
          <ProjPipelineInspector />
        </div>
      </section>

      <section
        id="code"
        class="page-section card card-border bg-base-100"
      >
        <div class="card-body gap-4">
          <div class="flex max-w-2xl flex-col gap-1">
            <h2 class="card-title text-xl">
              {{ t('examples.code.title') }}
            </h2>
            <p class="text-sm text-base-content/80">
              {{ t('examples.code.description') }}
            </p>
          </div>
          <ExampleCodeTabs />
        </div>
      </section>
    </div>
  </SidebarLayout>
</template>
