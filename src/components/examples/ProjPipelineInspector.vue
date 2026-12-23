<script setup lang="ts">
import type { CodeTab } from '@/components/examples/CodeTabs.vue'
import type { DropdownOption, DropdownOptionGroup } from '@/components/ui/forms/DropdownControl.vue'
import type { ProjCommands, ProjInspection } from '@/core/examples'
import type { PresetId } from '@/types/branded'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import CodeTabs from '@/components/examples/CodeTabs.vue'
import CompositePreview from '@/components/examples/CompositePreview.vue'
import ExampleFigure from '@/components/examples/ExampleFigure.vue'
import DropdownControl from '@/components/ui/forms/DropdownControl.vue'
import { useAtlasList } from '@/composables/useAtlasList'
import { useErrorMessage } from '@/composables/useErrorMessage'
import { useProjInspector } from '@/composables/useProjInspector'
import { createPresetId } from '@/types/branded'

type CommandTabId = keyof ProjCommands

const TAB_ORDER: readonly CommandTabId[] = ['pipeline', 'cct', 'pyproj', 'ogr2ogr']

const { t, locale } = useI18n()
const { atlasList } = useAtlasList()
const { errorMessage } = useErrorMessage()

const presetId = ref<PresetId>(createPresetId('france-departments-equal'))
const {
  inspection,
  selectedCode,
  selectedTerritory,
  selectTerritory,
  isLoading,
  error,
} = useProjInspector(presetId)

const presetOptionGroups = computed<DropdownOptionGroup[]>(() =>
  atlasList.value
    .map(group => ({
      key: group.id,
      label: group.label,
      options: group.options.flatMap(atlas =>
        atlas.layouts.map(layout => ({
          value: layout.id,
          label: atlas.layouts.length > 1 ? `${atlas.label} · ${layout.name}` : atlas.label,
          icon: atlas.icon,
        })),
      ),
    }))
    .filter(group => group.options.length > 0),
)

const selectedPresetLabel = computed(() => {
  for (const group of presetOptionGroups.value) {
    const match = group.options?.find(option => option.value === presetId.value)
    if (match) {
      return match.label
    }
  }
  return presetId.value
})

const territoryOptions = computed<DropdownOption[]>(() =>
  (inspection.value?.territories ?? []).map(territory => ({
    value: territory.code,
    label: territory.label,
    badge: territory.code,
  })),
)

const selectableCodes = computed<ReadonlySet<string>>(() =>
  new Set((inspection.value?.territories ?? []).map(territory => territory.code)),
)

const commandTabs = computed<CodeTab[]>(() => {
  const commands = selectedTerritory.value?.commands
  if (!commands) {
    return []
  }
  return TAB_ORDER.map(id => ({
    id,
    label: t(`examples.proj.tabs.${id}`),
    code: commands[id],
  }))
})

const coordFormat = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 4 }))
const pixelFormat = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }))

function formatExtent([[x0, y0], [x1, y1]]: ProjInspection['territories'][number]['clipExtent']): string {
  const f = (value: number) => pixelFormat.value.format(value)
  return `[${f(x0)}, ${f(y0)}] → [${f(x1)}, ${f(y1)}]`
}

function formatCodeList(items: ReadonlyArray<{ code: string, label: string }>): string {
  return items.map(({ code, label }) => `${label} (${code})`).join(', ')
}
</script>

<template>
  <ExampleFigure
    :error-message="error ? errorMessage(error) : null"
    :loading="isLoading && !inspection"
  >
    <template #controls>
      <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:max-w-2xl">
        <DropdownControl
          v-model="presetId"
          class="min-w-0"
          :label="t('examples.proj.preset')"
          icon="ri-map-2-line"
          :option-groups="presetOptionGroups"
        />
        <DropdownControl
          v-if="territoryOptions.length > 0"
          :model-value="selectedCode"
          class="min-w-0"
          :label="t('examples.proj.territory')"
          icon="ri-focus-3-line"
          :options="territoryOptions"
          @update:model-value="selectTerritory"
        />
      </div>
    </template>

    <template #map>
      <div
        v-if="inspection"
        class="overflow-hidden rounded-box bg-base-200/40"
      >
        <CompositePreview
          :scene="inspection.scene"
          :label="t('examples.proj.previewLabel', { preset: selectedPresetLabel })"
          :selected-code="selectedCode"
          :selectable-codes="selectableCodes"
          :sample-marker="selectedTerritory?.pixel ?? null"
          @select="selectTerritory"
        />
      </div>
    </template>

    <div
      v-if="inspection && selectedTerritory"
      class="flex flex-col gap-3"
    >
      <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs tabular-nums text-base-content/75">
        <span class="font-medium text-base-content">
          {{ selectedTerritory.label }}
          <span class="font-normal text-base-content/60">({{ selectedTerritory.code }})</span>
        </span>
        <span>{{ selectedTerritory.projectionName }}</span>
        <span v-if="selectedTerritory.sample && selectedTerritory.pixel">
          {{ t('examples.proj.sample') }}
          {{ coordFormat.format(selectedTerritory.sample[0]) }}°, {{ coordFormat.format(selectedTerritory.sample[1]) }}°
          → {{ pixelFormat.format(selectedTerritory.pixel[0]) }}, {{ pixelFormat.format(selectedTerritory.pixel[1]) }} px
        </span>
        <span>
          {{ t('examples.proj.clip') }} {{ formatExtent(selectedTerritory.clipExtent) }}
        </span>
      </div>

      <p
        v-if="inspection.emptyClipCodes.length > 0"
        class="text-xs text-base-content/70"
      >
        {{ t('examples.proj.omittedEmpty', { list: formatCodeList(inspection.emptyClipCodes) }) }}
      </p>
      <p
        v-if="inspection.unsupported.length > 0"
        class="text-xs text-base-content/70"
      >
        {{ t('examples.proj.unsupported', { list: formatCodeList(inspection.unsupported) }) }}
      </p>

      <CodeTabs
        v-if="commandTabs.length > 0"
        :tabs="commandTabs"
        :tablist-label="t('examples.proj.commandTabsLabel')"
      />
    </div>
  </ExampleFigure>
</template>
