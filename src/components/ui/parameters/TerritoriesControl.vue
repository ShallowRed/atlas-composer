<script setup lang="ts">
import type { ProjectionId, TerritoryCode } from '@/types/branded'
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TerritoryParameterControls from '@/components/ui/parameters/TerritoryParameterControls.vue'
import ProjectionDropdown from '@/components/ui/projections/ProjectionDropdown.vue'
import { useProjectionConfig } from '@/composables/useProjectionConfig'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTerritoryTransforms } from '@/composables/useTerritoryTransforms'
import { FALLBACK_PROJECTION_ID, PROPOSED_PROJECTION_IDS } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { isZoneCode } from '@/core/zones'
import { useCompositionStore } from '@/stores/composition'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useViewStore } from '@/stores/view'

const { t } = useI18n()

const {
  territories,
  projectionRecommendations,
  projectionGroups,
  selectedProjection,
  differsFromReference,
  resetTransforms,
  resetTerritoryToDefaults,
  changeTerritoryProjection,
} = useTerritoryTransforms()

const { selectedTerritory, selectTerritory, clearSelection } = useSelectedTerritory()

const { getTerritoryFamily } = useProjectionConfig()

const parameterStore = useParameterStore()

const viewStore = useViewStore()

const presetDefaults = usePresetDefaultsStore()

const compositionStore = useCompositionStore()

const backButton = ref<HTMLButtonElement>()
const rowButtons = ref<HTMLButtonElement[]>([])
const listHeading = ref<HTMLElement>()

// A traced zone has a name that the person writes, and leaves the composition by its own button
const selectedZone = computed(() => selectedTerritory.value && isZoneCode(selectedTerritory.value.code) ? selectedTerritory.value : null)

// An emptied name gives back the current name
function renameSelectedZone(event: Event) {
  const input = event.target as HTMLInputElement
  const name = input.value.trim()
  if (selectedZone.value && name) {
    compositionStore.renameZone(selectedZone.value.code, name)
  }
  else if (selectedZone.value) {
    input.value = selectedZone.value.name
  }
}

// The focus goes to the first row of the list, or to its heading when no territory remains
async function removeSelectedZone() {
  if (selectedZone.value) {
    const { code } = selectedZone.value
    clearSelection()
    compositionStore.removeZone(code)
    await nextTick()
    const target = rowButtons.value[0] ?? listHeading.value
    target?.focus()
  }
}

// The reason of the projection that the proposal gave to the selected territory, while the territory keeps it
const projectionReason = computed(() => {
  const territory = selectedTerritory.value
  const reason = territory ? presetDefaults.proposal?.reasons[territory.code] : undefined
  return territory && reason && PROPOSED_PROJECTION_IDS[reason] === getTerritoryProjection(territory.code)
    ? t(`proposal.reasons.${reason}`)
    : null
})

const selectedTerritoryDiffers = computed(() => {
  const territory = selectedTerritory.value
  return territory !== null && presetDefaults.territoryDiffersFromPreset(territory.code, parameterStore.getTerritoryParameters(territory.code))
})

function getTerritoryProjection(territoryCode: TerritoryCode): ProjectionId {
  return parameterStore.getTerritoryProjection(territoryCode) || selectedProjection.value || FALLBACK_PROJECTION_ID
}

function getProjectionLabel(territoryCode: TerritoryCode) {
  const projectionId = getTerritoryProjection(territoryCode)
  return t(projectionRegistry.get(projectionId)?.name ?? projectionId)
}

function changeSelectedTerritoryProjection(projectionId: ProjectionId) {
  if (selectedTerritory.value) {
    changeTerritoryProjection(selectedTerritory.value.code, projectionId)
  }
}

async function openTerritory(territoryCode: TerritoryCode) {
  selectTerritory(territoryCode)
  await nextTick()
  backButton.value?.focus()
}

async function closeTerritory() {
  const territoryCode = selectedTerritory.value?.code
  clearSelection()
  await nextTick()
  rowButtons.value.find(button => button.dataset.territory === territoryCode)?.focus()
}

watch(selectedTerritory, (territory) => {
  if (territory === null) {
    clearSelection()
  }
})

onUnmounted(clearSelection)
</script>

<template>
  <template v-if="selectedTerritory === null">
    <div class="flex items-center justify-between gap-2 mb-2">
      <h3
        ref="listHeading"
        tabindex="-1"
        class="text-sm font-semibold flex items-center gap-2"
      >
        <i class="ri-shapes-line" />
        {{ t('territory.territories') }}
      </h3>
      <button
        type="button"
        class="btn btn-ghost btn-xs"
        :disabled="!differsFromReference"
        @click="resetTransforms"
      >
        <i class="ri-restart-line" />
        {{ t('territory.reset') }}
      </button>
    </div>
    <ul class="menu w-full p-0">
      <li
        v-for="territory in territories"
        :key="territory.code"
      >
        <button
          ref="rowButtons"
          type="button"
          class="flex items-center gap-3 px-2 text-left whitespace-normal"
          :data-territory="territory.code"
          @click="openTerritory(territory.code)"
        >
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-medium">{{ territory.name }}</span>
            <span class="block text-xs opacity-70">{{ getProjectionLabel(territory.code) }}</span>
          </span>
          <span class="badge badge-sm badge-ghost">{{ territory.code }}</span>
          <i class="ri-arrow-right-s-line text-lg opacity-70" />
        </button>
      </li>
    </ul>
  </template>

  <template v-else>
    <button
      ref="backButton"
      type="button"
      class="btn btn-ghost btn-sm -ml-2 px-2 mb-2"
      @click="closeTerritory"
    >
      <i class="ri-arrow-left-s-line text-lg" />
      {{ t('territory.territories') }}
    </button>
    <div class="flex items-center justify-between gap-2 mb-4">
      <h3 class="text-base font-semibold flex items-center gap-2 min-w-0">
        <span class="min-w-0">{{ selectedTerritory.name }}</span>
        <span class="badge badge-sm badge-ghost shrink-0">{{ selectedTerritory.code }}</span>
      </h3>
      <button
        type="button"
        class="btn btn-ghost btn-sm btn-square"
        :title="t('territory.resetOne')"
        :aria-label="t('territory.resetOne')"
        :disabled="!selectedTerritoryDiffers"
        @click="resetTerritoryToDefaults(selectedTerritory.code)"
      >
        <i class="ri-restart-line text-base" />
      </button>
    </div>

    <div
      v-if="selectedZone"
      class="mb-6 flex items-end gap-2"
    >
      <label class="flex min-w-0 flex-1 flex-col gap-1 text-xs">
        {{ t('zones.detail.name') }}
        <input
          type="text"
          class="input input-sm w-full"
          :value="selectedZone.name"
          @change="renameSelectedZone"
        >
      </label>
      <button
        type="button"
        class="btn btn-sm btn-ghost text-error"
        @click="removeSelectedZone"
      >
        <i
          class="ri-delete-bin-line"
          aria-hidden="true"
        />
        {{ t('zones.detail.remove') }}
      </button>
    </div>

    <div class="mb-6">
      <ProjectionDropdown
        :model-value="getTerritoryProjection(selectedTerritory.code)"
        :label="t('projection.cartographic')"
        :projection-groups="projectionGroups"
        :recommendations="projectionRecommendations"
        @update:model-value="changeSelectedTerritoryProjection"
      />
      <p
        v-if="projectionReason"
        class="text-xs text-base-content/70 mt-1"
      >
        {{ projectionReason }}
      </p>
    </div>

    <TerritoryParameterControls
      :territory-code="selectedTerritory.code"
      :projection-family="getTerritoryFamily(selectedTerritory.code)"
      :view="viewStore.positioningView"
    />
  </template>
</template>
