<script setup lang="ts">
import type { TerritoryGroup } from '@/composables/useTerritoryGroups'
import type { TerritoryCode } from '@/types/branded'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import { filterCollectionSetsByType, useCollectionSet } from '@/composables/useCollectionSet'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { useTerritoryGroups } from '@/composables/useTerritoryGroups'
import { useAtlasStore } from '@/stores/atlas'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'

const { t } = useI18n()
const { localize } = useLocalizedName()
const atlasStore = useAtlasStore()
const compositionStore = useCompositionStore()
const geoDataStore = useGeoDataStore()

const WIDE_LABEL_LENGTH = 20

type ToggledGroup = Omit<TerritoryGroup, 'territories'> & {
  selectedCount: number
  totalCount: number
  territories: Array<TerritoryGroup['territories'][number] & { isActive: boolean, isWide: boolean }>
}

const activeTerritories = computed(() => {
  return geoDataStore.filteredTerritories
})

const activeTerritoryCodesSet = computed(() => {
  return new Set(activeTerritories.value.map(t => t.code))
})

const atlasCollections = computed(() => atlasStore.territoryCollections)

const availableCollectionSets = computed(() => {
  const collections = atlasCollections.value
  if (!collections) {
    return []
  }

  const allowedKeys = filterCollectionSetsByType(collections, 'mutually-exclusive')

  return Object.entries(collections)
    .filter(([key]) => allowedKeys.includes(key))
    .map(([key, value]) => ({
      id: key,
      label: localize(value.label),
    }))
})

const defaultCollectionSet = useCollectionSet('territoryManager', 'mutually-exclusive')

const selectedCollectionSet = ref<string | undefined>(defaultCollectionSet.value)

watch(() => defaultCollectionSet.value, (newDefault) => {
  selectedCollectionSet.value = newDefault
}, { immediate: true })

const collectionSetToDisplay = computed(() => {
  if (selectedCollectionSet.value && atlasCollections.value?.[selectedCollectionSet.value]) {
    return selectedCollectionSet.value
  }

  return defaultCollectionSet.value
})

const groupsOfCollectionSet = useTerritoryGroups(collectionSetToDisplay)

// An atlas without territory collections lists no territory to toggle
const territoryGroups = computed((): ToggledGroup[] => {
  if (!atlasCollections.value) {
    return []
  }
  return groupsOfCollectionSet.value.map((group) => {
    const territories = group.territories.map(territory => ({
      ...territory,
      isActive: activeTerritoryCodesSet.value.has(territory.code),
      isWide: group.territories.length === 1 || territory.name.length > WIDE_LABEL_LENGTH,
    }))
    return {
      ...group,
      selectedCount: territories.filter(territory => territory.isActive).length,
      totalCount: territories.length,
      territories,
    }
  })
})

function toggleTerritory(code: TerritoryCode, isActive: boolean) {
  if (isActive) {
    compositionStore.removeTerritoryFromComposite(code)
  }
  else {
    compositionStore.addTerritoryToComposite(code)
  }
}
</script>

<template>
  <PanelSection :title="t('mode.select')">
    <div class="flex flex-col gap-3">
      <!-- Collection Set Selector -->
      <div
        v-if="availableCollectionSets.length > 1"
        class="flex flex-col gap-1"
      >
        <label
          for="territory-set-grouping"
          class="text-xs font-medium text-base-content/70"
        >
          {{ t('territory.setManager.groupingLogic') }}
        </label>
        <select
          id="territory-set-grouping"
          v-model="selectedCollectionSet"
          class="select select-sm w-full"
        >
          <option
            v-for="collectionSet in availableCollectionSets"
            :key="collectionSet.id"
            :value="collectionSet.id"
          >
            {{ collectionSet.label }}
          </option>
        </select>
      </div>

      <!-- Territory Groups -->
      <div
        v-for="group in territoryGroups"
        :key="group.id"
        class="flex flex-col gap-1"
      >
        <div
          v-if="group.label"
          class="flex items-center justify-between gap-2 text-xs"
        >
          <span class="font-medium text-base-content/70">{{ group.label }}</span>
          <span class="text-base-content/60 tabular-nums">{{ group.selectedCount }} / {{ group.totalCount }}</span>
        </div>

        <div class="-mx-1.5 grid grid-cols-1 gap-x-2 gap-y-0.5 sm:grid-cols-2">
          <label
            v-for="territory in group.territories"
            :key="territory.code"
            class="flex cursor-pointer items-center gap-2 rounded-field px-1.5 py-1 text-xs leading-snug transition-colors hover:bg-base-200 has-disabled:cursor-not-allowed has-disabled:opacity-50"
            :class="{ 'col-span-full': territory.isWide }"
          >
            <input
              type="checkbox"
              class="checkbox checkbox-sm shrink-0"
              :checked="territory.isActive"
              @change="toggleTerritory(territory.code, territory.isActive)"
            >
            <span>{{ territory.name }}</span>
          </label>
        </div>
      </div>

      <!-- Empty State -->
      <div
        v-if="territoryGroups.length === 0"
        class="text-xs text-base-content/70 italic text-center py-4"
      >
        {{ t('territory.setManager.noCollections') }}
      </div>
    </div>
  </PanelSection>
</template>
