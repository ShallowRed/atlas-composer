<script setup lang="ts">
import type { TerritoryOutline as Outline, TerritoryMeasure } from '@/core/measures'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import TerritoryOutline from '@/components/atlases/TerritoryOutline.vue'
import { useMeasureFormat } from '@/composables/useMeasureFormat'
import { scalesOf } from '@/core/measures'
import { invertedPair } from '@/core/measures/directions'

const props = defineProps<{
  territories: readonly TerritoryMeasure[]
  outlineOf: (code: string) => Outline | undefined
  reference: TerritoryMeasure
  selected: TerritoryMeasure | undefined
  nameOf: (code: string) => string
}>()

const emit = defineEmits<{ select: [code: string] }>()

const { t } = useI18n()
const { roundScale, formatScales, formatFactor } = useMeasureFormat()

// Scales that read the same keep the order of the atlas
const rankedScale = (scale: number | undefined) => scale === undefined ? -1 : roundScale(scale)

const items = computed(() => props.territories
  .map((territory) => {
    const scales = scalesOf(territory, props.reference)
    return {
      code: territory.code,
      name: props.nameOf(territory.code),
      outline: props.outlineOf(territory.code),
      scale: scales[0],
      text: formatScales(scales) || t('atlasPage.territories.missing'),
    }
  })
  .sort((a, b) => rankedScale(b.scale) - rankedScale(a.scale)))

const inversion = computed(() => {
  const pair = invertedPair([props.reference, ...props.territories], props.reference)
  return pair && t('atlasPage.comparison.inversion', {
    larger: props.nameOf(pair.larger.code),
    smaller: props.nameOf(pair.smaller.code),
    onGround: formatFactor(pair.onGround),
    onMap: formatFactor(pair.onMap),
  })
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <p
      v-if="inversion"
      class="max-w-prose text-sm"
    >
      {{ inversion }}
    </p>
    <ul class="menu grid w-auto grid-cols-3 items-stretch gap-2 p-0 sm:grid-cols-4 lg:grid-cols-6">
      <li
        v-for="item in items"
        :key="item.code"
      >
        <button
          type="button"
          class="flex h-full w-full flex-col items-center justify-start gap-2 p-2 text-center"
          :aria-current="item.code === selected?.code ? 'true' : undefined"
          @click="emit('select', item.code)"
        >
          <TerritoryOutline
            v-if="item.outline"
            :outline="item.outline"
            :scale="item.scale"
            class="aspect-square w-full max-w-24"
          />
          <span
            class="tabular-nums"
            :class="item.scale === undefined ? 'text-base-content/70' : 'font-semibold'"
          >{{ item.text }}</span>
          <span class="leading-tight text-base-content/80">{{ item.name }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
