<script setup lang="ts">
import type { TerritoryCode } from '@/types/branded'
import { computed, nextTick, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import PanelSection from '@/components/ui/primitives/PanelSection.vue'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { isZoneCode } from '@/core/zones'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'

const { t } = useI18n()
const compositionStore = useCompositionStore()
const entriesStore = useCompositionEntriesStore()
const { localize } = useLocalizedName()

const zones = computed(() => entriesStore.entries
  .filter(({ code }) => isZoneCode(code))
  .map(({ code, name }) => ({ code, name: localize(name) })))

const section = useTemplateRef<InstanceType<typeof PanelSection>>('section')
const removeButtons = useTemplateRef<HTMLButtonElement[]>('removeButtons')

// The focus goes to the zone that follows the removed one, else the one that precedes it, else the heading
async function remove(code: TerritoryCode) {
  const index = zones.value.findIndex(zone => zone.code === code)
  const target = zones.value[index + 1]?.code ?? zones.value[index - 1]?.code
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
        class="list-row items-center py-1 pl-2 pr-1"
      >
        <span class="list-col-grow min-w-0 truncate">{{ zone.name }}</span>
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
