<script setup lang="ts">
import type { TerritoryCode } from '@/types/branded'
import { computed, nextTick, onUnmounted, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { formatGeoBounds, isZoneCode, zoneBox } from '@/core/zones'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useUIStore } from '@/stores/ui'

const { t, locale } = useI18n()
const compositionStore = useCompositionStore()
const entriesStore = useCompositionEntriesStore()
const uiStore = useUIStore()
const { localize } = useLocalizedName()

const cardinals = computed(() => ({
  north: t('zones.bounds.north'),
  south: t('zones.bounds.south'),
  east: t('zones.bounds.east'),
  west: t('zones.bounds.west'),
}))

const zones = computed(() => entriesStore.entries
  .filter(({ code }) => isZoneCode(code))
  .map((entry) => {
    const box = zoneBox(entry)
    return {
      code: entry.code,
      name: localize(entry.name),
      boundsLabel: box ? formatGeoBounds(box, locale.value, cardinals.value) : null,
    }
  }))

const section = useTemplateRef<InstanceType<typeof PanelSection>>('section')
const removeButtons = useTemplateRef<HTMLButtonElement[]>('removeButtons')

function hoverZone(code: TerritoryCode) {
  uiStore.setHoveredTerritory(code)
}

function unhoverZone(code: TerritoryCode) {
  uiStore.clearHoveredTerritory(code)
}

function onRowFocusOut(event: FocusEvent, code: TerritoryCode) {
  const row = event.currentTarget
  const next = event.relatedTarget
  if (row instanceof HTMLElement && next instanceof Node && row.contains(next)) {
    return
  }
  unhoverZone(code)
}

// The focus goes to the zone that follows the removed one, else the one that precedes it, else the heading
async function remove(code: TerritoryCode) {
  const index = zones.value.findIndex(zone => zone.code === code)
  const target = zones.value[index + 1]?.code ?? zones.value[index - 1]?.code
  uiStore.clearHoveredTerritory(code)
  compositionStore.removeZone(code)
  await nextTick()
  const next = target ? removeButtons.value?.find(button => button.dataset.zone === target) : undefined
  if (next) {
    next.focus()
  }
  else {
    section.value?.focusTitle()
  }
}

onUnmounted(() => {
  uiStore.clearHoveredTerritory()
})
</script>

<template>
  <PanelSection
    ref="section"
    :title="t('zones.list.title')"
  >
    <ul
      v-if="zones.length > 0"
      class="list"
    >
      <li
        v-for="zone in zones"
        :key="zone.code"
        class="list-row items-center rounded-field py-1.5 pl-2 pr-1 transition-colors"
        :class="{ 'bg-base-content/10': uiStore.hoveredTerritoryCode === zone.code }"
        :data-zone-row="zone.code"
        @pointerenter="hoverZone(zone.code)"
        @pointerleave="unhoverZone(zone.code)"
        @focusin="hoverZone(zone.code)"
        @focusout="onRowFocusOut($event, zone.code)"
      >
        <div class="list-col-grow min-w-0">
          <span
            class="block truncate text-sm"
            data-zone-name
          >{{ zone.name }}</span>
          <span
            v-if="zone.boundsLabel"
            class="block truncate text-xs text-base-content/60 tabular-nums"
            data-zone-bounds
          >{{ zone.boundsLabel }}</span>
        </div>
        <button
          ref="removeButtons"
          type="button"
          class="btn btn-ghost btn-xs btn-square"
          :data-zone="zone.code"
          :aria-label="t('zones.list.remove', { name: zone.name })"
          :title="t('zones.list.remove', { name: zone.name })"
          @click="remove(zone.code)"
        >
          <i
            class="ri-delete-bin-line"
            aria-hidden="true"
          />
        </button>
      </li>
    </ul>
    <p
      v-else
      class="text-xs text-base-content/70"
    >
      {{ t('zones.list.empty') }}
    </p>
    <slot />
  </PanelSection>
</template>
