<script setup lang="ts">
import type { ProjectionId, TerritoryCode } from '@/types/branded'
import { computed, nextTick, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TerritoryParameterControls from '@/components/ui/parameters/TerritoryParameterControls.vue'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import ProjectionDropdown from '@/components/ui/projections/ProjectionDropdown.vue'
import { useProjectionConfig } from '@/composables/useProjectionConfig'
import { useSelectedTerritory } from '@/composables/useSelectedTerritory'
import { useTerritoryData } from '@/composables/useTerritoryData'
import { useViewState } from '@/composables/useViewState'
import { DEFAULT_TERRITORY_PROJECTION_ID, PROPOSED_PROJECTION_IDS } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { isZoneCode } from '@/core/zones'
import { useCompositionStore } from '@/stores/composition'
import { useParameterStore } from '@/stores/parameters'
import { usePresetDefaultsStore } from '@/stores/presetDefaults'
import { useUIStore } from '@/stores/ui'
import { useViewStore } from '@/stores/view'

const { t } = useI18n()

const { territories } = useTerritoryData()

const { selectedTerritory, selectTerritory, clearSelection } = useSelectedTerritory()

const { getTerritoryFamily } = useProjectionConfig()

const { isFreeWorldMode } = useViewState()

const parameterStore = useParameterStore()

const presetDefaults = usePresetDefaultsStore()

const compositionStore = useCompositionStore()

const uiStore = useUIStore()

const viewStore = useViewStore()

const backButton = ref<HTMLButtonElement>()
const rowButtons = ref<HTMLButtonElement[]>([])
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')
const listSection = useTemplateRef<InstanceType<typeof PanelSection>>('listSection')

// A traced zone has a name that the person writes, and leaves the composition by its own button
const selectedZone = computed(() => selectedTerritory.value && isZoneCode(selectedTerritory.value.code) ? selectedTerritory.value : null)

// A zone traced on the map opens with its name selected
watch([selectedZone, () => uiStore.namedZoneCode], ([zone, namedCode]) => {
  if (zone && zone.code === namedCode) {
    uiStore.namedZoneCode = null
    nameInput.value?.focus()
    nameInput.value?.select()
  }
}, { flush: 'post' })

function toggleInsetTracing() {
  if (uiStore.isTracingInset) {
    uiStore.stopTracingInset()
  }
  else {
    uiStore.startTracingInset()
  }
}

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

function cancelRenameZone(event: KeyboardEvent) {
  const input = event.target as HTMLInputElement
  if (selectedZone.value) {
    input.value = selectedZone.value.name
  }
  input.blur()
}

// The focus goes to the first row of the list, or to its heading when no territory remains
async function removeSelectedZone() {
  if (selectedZone.value) {
    const { code } = selectedZone.value
    clearSelection()
    compositionStore.removeZone(code)
    await nextTick()
    if (rowButtons.value[0]) {
      rowButtons.value[0].focus()
    }
    else {
      listSection.value?.focusTitle()
    }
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

const selectedTerritoryIndex = computed(() => {
  const territory = selectedTerritory.value
  return territory ? territories.value.findIndex(({ code }) => code === territory.code) : -1
})

const selectedTerritoryDiffers = computed(() => {
  const territory = selectedTerritory.value
  return territory !== null && presetDefaults.territoryDiffersFromPreset(territory.code, parameterStore.getTerritoryParameters(territory.code))
})

const modifiedTerritoryCodes = computed(() => new Set(
  territories.value
    .filter(territory => presetDefaults.territoryDiffersFromPreset(territory.code, parameterStore.getTerritoryParameters(territory.code)))
    .map(territory => territory.code),
))

function getTerritoryProjection(territoryCode: TerritoryCode): ProjectionId {
  return parameterStore.getTerritoryProjection(territoryCode) || DEFAULT_TERRITORY_PROJECTION_ID
}

function getProjectionLabel(territoryCode: TerritoryCode) {
  const projectionId = getTerritoryProjection(territoryCode)
  return t(projectionRegistry.get(projectionId)?.name ?? projectionId)
}

function changeSelectedTerritoryProjection(projectionId: ProjectionId) {
  if (selectedTerritory.value) {
    parameterStore.changeTerritoryProjection(selectedTerritory.value.code, projectionId)
  }
}

function hoverTerritory(territoryCode: TerritoryCode) {
  uiStore.setHoveredTerritory(territoryCode)
}

function unhoverTerritory(territoryCode: TerritoryCode) {
  uiStore.clearHoveredTerritory(territoryCode)
}

function selectAdjacentTerritory(delta: -1 | 1) {
  const count = territories.value.length
  if (count <= 1 || selectedTerritoryIndex.value < 0) {
    return
  }
  const nextIndex = (selectedTerritoryIndex.value + delta + count) % count
  const target = territories.value[nextIndex]
  if (target) {
    selectTerritory(target.code)
  }
}

async function openTerritory(territoryCode: TerritoryCode) {
  uiStore.clearHoveredTerritory()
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

onUnmounted(() => {
  uiStore.stopTracingInset()
  uiStore.clearHoveredTerritory()
  clearSelection()
})
</script>

<template>
  <PanelSection
    v-if="selectedTerritory === null"
    ref="listSection"
    :title="t('territory.territories')"
  >
    <template #action>
      <button
        type="button"
        class="btn btn-ghost btn-xs"
        :disabled="!compositionStore.differsFromReference"
        @click="compositionStore.resetTransforms"
      >
        <i
          class="ri-restart-line"
          aria-hidden="true"
        />
        {{ t('territory.reset') }}
      </button>
    </template>
    <ul class="menu w-full p-0">
      <li
        v-for="territory in territories"
        :key="territory.code"
      >
        <button
          ref="rowButtons"
          type="button"
          class="flex items-center gap-3 px-2 text-left whitespace-normal"
          :class="{ 'bg-base-content/10': uiStore.hoveredTerritoryCode === territory.code }"
          :data-territory="territory.code"
          @click="openTerritory(territory.code)"
          @pointerenter="hoverTerritory(territory.code)"
          @pointerleave="unhoverTerritory(territory.code)"
          @focus="hoverTerritory(territory.code)"
          @blur="unhoverTerritory(territory.code)"
        >
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-medium">{{ territory.name }}</span>
            <span class="block text-xs text-base-content/70">{{ getProjectionLabel(territory.code) }}</span>
          </span>
          <span class="flex shrink-0 items-center gap-2">
            <span
              v-if="modifiedTerritoryCodes.has(territory.code)"
              class="size-1.5 shrink-0 rounded-full bg-primary"
              :title="t('territory.modified')"
              aria-hidden="true"
            />
            <span
              v-if="modifiedTerritoryCodes.has(territory.code)"
              class="sr-only"
            >{{ t('territory.modified') }}</span>
            <span class="badge badge-sm badge-ghost">{{ territory.code }}</span>
          </span>
          <i
            class="ri-arrow-right-s-line text-lg text-base-content/70"
            aria-hidden="true"
          />
        </button>
      </li>
    </ul>
    <button
      v-if="!isFreeWorldMode"
      type="button"
      class="btn btn-sm self-start"
      :aria-pressed="uiStore.isTracingInset"
      :disabled="compositionStore.zoneTracingDisabled"
      @click="toggleInsetTracing"
    >
      <i
        class="ri-zoom-in-line"
        aria-hidden="true"
      />
      {{ t('zones.inset.add') }}
    </button>
  </PanelSection>

  <div
    v-else
    class="flex flex-col gap-1"
  >
    <div class="flex items-center justify-between gap-2">
      <button
        ref="backButton"
        type="button"
        class="btn btn-ghost btn-sm -ml-2 px-2"
        @click="closeTerritory"
      >
        <i
          class="ri-arrow-left-s-line text-lg"
          aria-hidden="true"
        />
        {{ t('territory.territories') }}
      </button>
      <div
        v-if="territories.length > 1 && selectedTerritoryIndex >= 0"
        class="flex items-center gap-1.5"
      >
        <span class="text-xs text-base-content/60 tabular-nums">
          {{ selectedTerritoryIndex + 1 }} / {{ territories.length }}
        </span>
        <div class="join">
          <button
            type="button"
            class="btn btn-ghost btn-xs btn-square join-item"
            :title="t('territory.previous')"
            :aria-label="t('territory.previous')"
            @click="selectAdjacentTerritory(-1)"
          >
            <i
              class="ri-arrow-left-s-line text-base"
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-xs btn-square join-item"
            :title="t('territory.next')"
            :aria-label="t('territory.next')"
            @click="selectAdjacentTerritory(1)"
          >
            <i
              class="ri-arrow-right-s-line text-base"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    </div>
    <PanelSection :title="selectedTerritory.name">
      <template #action>
        <span class="badge badge-sm badge-ghost ml-auto shrink-0">{{ selectedTerritory.code }}</span>
        <button
          type="button"
          class="btn btn-ghost btn-sm btn-square"
          :title="t('territory.resetOne')"
          :aria-label="t('territory.resetOne')"
          :disabled="!selectedTerritoryDiffers"
          @click="compositionStore.resetTerritoryToDefaults(selectedTerritory.code)"
        >
          <i
            class="ri-restart-line text-base"
            aria-hidden="true"
          />
        </button>
      </template>

      <div
        v-if="selectedZone"
        class="flex items-end gap-2"
      >
        <label class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="text-xs font-medium text-base-content/70">{{ t('zones.detail.name') }}</span>
          <input
            ref="nameInput"
            type="text"
            class="input input-sm w-full"
            :value="selectedZone.name"
            @change="renameSelectedZone"
            @keydown.escape="cancelRenameZone"
          >
        </label>
        <button
          type="button"
          class="btn btn-sm btn-ghost"
          @click="removeSelectedZone"
        >
          <i
            class="ri-delete-bin-line text-error"
            aria-hidden="true"
          />
          {{ t('zones.detail.remove') }}
        </button>
      </div>

      <div class="flex flex-col gap-1">
        <ProjectionDropdown
          :model-value="getTerritoryProjection(selectedTerritory.code)"
          :label="t('projection.cartographic')"
          :projection-groups="viewStore.projectionGroups"
          :recommendations="viewStore.projectionRecommendations"
          @update:model-value="changeSelectedTerritoryProjection"
        />
        <p
          v-if="projectionReason"
          class="text-xs text-base-content/70"
        >
          {{ projectionReason }}
        </p>
      </div>

      <TerritoryParameterControls
        :territory-code="selectedTerritory.code"
        :projection-family="getTerritoryFamily(selectedTerritory.code)"
      />
    </PanelSection>
  </div>
</template>
