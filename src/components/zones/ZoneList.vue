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

// The focus goes to the zone that follows the removed one, or to the heading when none follows
async function remove(code: TerritoryCode) {
  const following = zones.value[zones.value.findIndex(zone => zone.code === code) + 1]?.code
  compositionStore.removeZone(code)
  await nextTick()
  const next = removeButtons.value?.find(button => button.dataset.zone === following)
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
      class="flex flex-col gap-1"
    >
      <li
        v-for="zone in zones"
        :key="zone.code"
        class="flex items-center justify-between gap-2 rounded-field border border-base-300 py-1 pl-3 pr-1 text-sm"
      >
        <span class="min-w-0 truncate">{{ zone.name }}</span>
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
