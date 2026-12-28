<script setup lang="ts">
import type { CodeTab } from '@/components/examples/CodeTabs.vue'
import type { DropdownOption, DropdownOptionGroup } from '@/components/ui/forms/DropdownControl.vue'
import type { ProjCommands } from '@/core/examples'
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

// While the first preset loads, the settings and the commands keep their place, empty and out of reach
const hasTerritory = computed(() => isLoading.value || selectedTerritory.value !== null)
const EMPTY_LINE = '\u00A0'
const EMPTY_PIPELINE = `${'\n'.repeat(3)}${EMPTY_LINE}`

const commandTabs = computed<CodeTab[]>(() => {
  const commands = selectedTerritory.value?.commands
  if (commands === null) {
    return []
  }
  return TAB_ORDER.map(id => ({
    id,
    label: t(`examples.proj.tabs.${id}`),
    code: commands?.[id] ?? EMPTY_PIPELINE,
  }))
})

const coordFormat = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 4 }))
const pixelFormat = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }))

function formatCodeList(items: ReadonlyArray<{ code: string, label: string }>): string {
  return items.map(({ code, label }) => `${label} (${code})`).join(', ')
}
</script>

<template>
  <ExampleFigure
    :preset-id="presetId"
    :error-message="error ? errorMessage(error) : null"
    :loading="isLoading"
  >
    <template #controls>
      <DropdownControl
        v-model="presetId"
        class="min-w-0"
        :label="t('examples.proj.preset')"
        :option-groups="presetOptionGroups"
      />
      <DropdownControl
        v-if="hasTerritory"
        :disabled="!selectedTerritory"
        :model-value="selectedCode"
        class="min-w-0"
        :label="t('examples.proj.territory')"
        :options="territoryOptions"
        @update:model-value="selectTerritory"
      />
      <dl
        v-if="hasTerritory"
        class="flex flex-col gap-2 text-sm tabular-nums [&_dt]:text-xs [&_dt]:text-base-content/70"
      >
        <div>
          <dt>{{ t('territory.parameters.projectionShort') }}</dt>
          <dd>{{ selectedTerritory?.projectionName ?? EMPTY_LINE }}</dd>
        </div>
        <div v-if="!selectedTerritory">
          <dt>{{ t('examples.proj.sample') }}</dt>
          <dd>{{ EMPTY_LINE }}</dd>
        </div>
        <div v-else-if="selectedTerritory.sample && selectedTerritory.pixel">
          <dt>{{ t('examples.proj.sample') }}</dt>
          <dd>
            {{ coordFormat.format(selectedTerritory.sample[0]) }}°, {{ coordFormat.format(selectedTerritory.sample[1]) }}°
            → {{ pixelFormat.format(selectedTerritory.pixel[0]) }}, {{ pixelFormat.format(selectedTerritory.pixel[1]) }} px
          </dd>
        </div>
      </dl>
    </template>

    <template #map>
      <CompositePreview
        v-if="inspection"
        :scene="inspection.scene"
        :label="t('examples.proj.previewLabel', { preset: selectedPresetLabel })"
        :selected-codes="[selectedCode]"
        :selectable-codes="selectableCodes"
        :sample-marker="selectedTerritory?.pixel ?? null"
        @select="selectTerritory"
      />
    </template>

    <div
      v-if="hasTerritory"
      :inert="!selectedTerritory"
      class="flex flex-col gap-3"
    >
      <p
        v-if="inspection && inspection.emptyClipCodes.length > 0"
        class="text-xs text-base-content/70"
      >
        {{ t('examples.proj.omittedEmpty', { list: formatCodeList(inspection.emptyClipCodes) }) }}
      </p>
      <p
        v-if="inspection && inspection.unsupported.length > 0"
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
