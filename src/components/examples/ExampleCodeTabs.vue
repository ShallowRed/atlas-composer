<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTabList } from '@/composables/useTabList'

type SnippetId = 'd3' | 'plot' | 'proj' | 'cli'

const TAB_ORDER: readonly SnippetId[] = ['d3', 'plot', 'proj', 'cli']

const SNIPPETS: Record<SnippetId, string> = {
  d3: `import { getPreset } from '@atlas-composer/preset-library'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import { geoPath } from 'd3-geo'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const preset = await getPreset('france-standard')
if (preset) {
  const path = geoPath(loader.load(preset, { width: 960, height: 500 }))
  svg.selectAll('path')
    .data(departements.features)
    .join('path')
    .attr('d', path)
}`,
  plot: `import { getPreset } from '@atlas-composer/preset-library'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import * as Plot from '@observablehq/plot'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const preset = await getPreset('france-standard')
if (preset) {
  const projection = loader.load(preset, { width: 960, height: 500 })
  Plot.plot({
    width: 960,
    height: 500,
    projection: () => projection,
    marks: [
      Plot.geo({ type: 'Sphere' }, { stroke: '#ccc' }),
      Plot.geo(departements, { fill: 'density', stroke: '#fff' }),
    ],
  })
}`,
  proj: `import { getPreset } from '@atlas-composer/preset-library'
import { describeComposite } from '@atlas-composer/projection-loader/neutral'

const preset = await getPreset('france-standard')
if (preset) {
  const { territories } = describeComposite(preset)
  for (const { code, pipeline, clip } of territories) {
    console.log(code, pipeline, clip)
  }
}`,
  cli: `# Territories in longitude and latitude (RFC 7946)
npx @atlas-composer/cli territories france > france.geojson

# Composed layout for QGIS, tippecanoe and MapLibre (EPSG:3857)
npx @atlas-composer/cli compose france-standard --out france-standard.geojson

# PROJ pipelines and clip frames for cct, pyproj and GDAL
npx @atlas-composer/cli describe france-standard > france-standard.proj.json`,
}

const { t } = useI18n()
const activeId = ref<SnippetId>('d3')
const activeCode = computed(() => SNIPPETS[activeId.value])

const copyState = ref<'idle' | 'copied' | 'error'>('idle')
let resetTimer: number | undefined

function selectTab(id: SnippetId) {
  activeId.value = id
  copyState.value = 'idle'
}

const { tabId, panelId, onTabKeydown: moveToTab } = useTabList(
  useTemplateRef<HTMLButtonElement[]>('tabButtons'),
  computed(() => TAB_ORDER),
  activeId,
  selectTab,
)

async function copyCode() {
  if (resetTimer) {
    window.clearTimeout(resetTimer)
  }
  try {
    await navigator.clipboard.writeText(activeCode.value)
    copyState.value = 'copied'
    resetTimer = window.setTimeout(() => {
      copyState.value = 'idle'
    }, 2000)
  }
  catch {
    copyState.value = 'error'
    resetTimer = window.setTimeout(() => {
      copyState.value = 'idle'
    }, 3000)
  }
}

onBeforeUnmount(() => {
  if (resetTimer) {
    window.clearTimeout(resetTimer)
  }
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div
        role="tablist"
        :aria-label="t('examples.code.tablistLabel')"
        class="tabs tabs-box tabs-sm max-w-full flex-nowrap overflow-x-auto"
      >
        <button
          v-for="id in TAB_ORDER"
          :id="tabId(id)"
          ref="tabButtons"
          :key="id"
          type="button"
          role="tab"
          class="tab whitespace-nowrap"
          :aria-selected="activeId === id"
          :aria-controls="panelId(id)"
          :tabindex="activeId === id ? 0 : -1"
          @click="selectTab(id)"
          @keydown="moveToTab"
        >
          {{ t(`examples.code.tabs.${id}`) }}
        </button>
      </div>

      <button
        type="button"
        class="btn btn-sm gap-1.5"
        :class="{
          'btn-success': copyState === 'copied',
          'btn-error': copyState === 'error',
        }"
        @click="copyCode"
      >
        <i
          :class="copyState === 'copied' ? 'ri-check-line' : copyState === 'error' ? 'ri-error-warning-line' : 'ri-file-copy-line'"
          aria-hidden="true"
        />
        <span>{{ copyState === 'copied' ? t('examples.code.copied') : copyState === 'error' ? t('examples.code.copyError') : t('examples.code.copy') }}</span>
      </button>
    </div>

    <div
      :id="panelId(activeId)"
      role="tabpanel"
      :aria-labelledby="tabId(activeId)"
    >
      <pre class="overflow-x-auto rounded-box bg-base-200 p-4 text-xs leading-relaxed sm:text-sm"><code>{{ activeCode }}</code></pre>
    </div>
  </div>
</template>
