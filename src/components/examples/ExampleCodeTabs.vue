<script setup lang="ts">
import type { CodeTab } from '@/components/examples/CodeTabs.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import CodeTabs from '@/components/examples/CodeTabs.vue'

type SnippetId = 'd3' | 'plot' | 'proj' | 'cli'

const TAB_ORDER: readonly SnippetId[] = ['d3', 'plot', 'proj', 'cli']

const SNIPPETS: Record<SnippetId, string> = {
  d3: `import { getPreset } from '@atlas-composer/preset-library'
import { ProjectionLoader } from '@atlas-composer/projection-loader'
import { d3ProjectionFactories } from '@atlas-composer/projection-loader/helpers'
import { geoPath } from 'd3-geo'

const loader = new ProjectionLoader()
loader.registerAll(d3ProjectionFactories)

const preset = await getPreset('france-departments-equal')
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

const preset = await getPreset('france-departments-equal')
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

const preset = await getPreset('france-departments-equal')
if (preset) {
  const { territories } = describeComposite(preset)
  for (const { code, pipeline, clip } of territories) {
    console.log(code, pipeline, clip)
  }
}`,
  cli: `# Territories in longitude and latitude (RFC 7946)
npx @atlas-composer/cli territories france > france.geojson

# Composed layout for QGIS, tippecanoe and MapLibre (EPSG:3857)
npx @atlas-composer/cli compose france-departments-equal --out france-departments-equal.geojson

# PROJ pipelines and clip frames for cct, pyproj and GDAL
npx @atlas-composer/cli describe france-departments-equal > france-departments-equal.proj.json`,
}

const { t } = useI18n()

const tabs = computed<CodeTab[]>(() => TAB_ORDER.map(id => ({
  id,
  label: t(`examples.code.tabs.${id}`),
  code: SNIPPETS[id],
})))
</script>

<template>
  <CodeTabs
    :tabs="tabs"
    :tablist-label="t('examples.code.tablistLabel')"
  />
</template>
