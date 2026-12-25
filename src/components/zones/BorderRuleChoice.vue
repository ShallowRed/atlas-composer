<script setup lang="ts">
import type { BorderRule } from '@/core/atlases/border-rule'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import MapFootnote from '@/components/ui/primitives/MapFootnote.vue'
import { BORDER_RULES } from '@/core/atlases/border-rule'
import { useBordersStore } from '@/stores/borders'
import { useCompositionStore } from '@/stores/composition'

const { t } = useI18n()
const bordersStore = useBordersStore()
const compositionStore = useCompositionStore()

const id = useId()

const rule = computed({
  get: () => bordersStore.rule,
  set: (value: BorderRule) => compositionStore.setBorderRule(value),
})
</script>

<template>
  <div class="flex min-w-0 flex-1 gap-x-4 max-lg:flex-col max-lg:gap-y-1 lg:items-center">
    <div class="flex min-w-0 shrink-0 items-center gap-2">
      <span :id="id">{{ t('zones.borders.label') }}</span>
      <div
        class="tabs tabs-box tabs-sm w-fit flex-nowrap"
        role="radiogroup"
        :aria-labelledby="id"
      >
        <label
          v-for="value in BORDER_RULES"
          :key="value"
          class="tab whitespace-nowrap max-sm:px-2"
        >
          <input
            v-model="rule"
            type="radio"
            :name="id"
            :value="value"
            :disabled="compositionStore.zoneTracingDisabled"
          >
          {{ t(`zones.borders.rules.${value}`) }}
        </label>
      </div>
    </div>
    <div class="flex min-w-0 lg:flex-1">
      <MapFootnote :summary="t('zones.borders.source')">
        {{ t(`zones.borders.notes.${rule}`) }}
      </MapFootnote>
    </div>
  </div>
</template>
