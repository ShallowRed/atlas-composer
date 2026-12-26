<script setup lang="ts">
import type { TerritoryMeasure } from '@/core/measures'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DistanceMap from '@/components/atlases/DistanceMap.vue'
import { useMeasureFormat } from '@/composables/useMeasureFormat'
import { distanceKm } from '@/core/measures'
import { canvasBearing, compassPoint, initialBearing } from '@/core/measures/directions'

const props = defineProps<{
  territories: readonly TerritoryMeasure[]
  reference: TerritoryMeasure
  selected: TerritoryMeasure | undefined
  nameOf: (code: string) => string
}>()

const emit = defineEmits<{ select: [code: string] }>()

const { t } = useI18n()
const { formatDistance } = useMeasureFormat()

const rows = computed(() => props.territories
  .map((territory) => {
    const km = distanceKm(props.reference.centroid, territory.centroid)
    const real = initialBearing(props.reference.centroid, territory.centroid)
    const [from, to] = [props.reference.frames[0]?.anchor, territory.frames[0]?.anchor]
    const drawn = from && to ? canvasBearing(from, to) : null
    return {
      code: territory.code,
      name: props.nameOf(territory.code),
      km,
      distance: formatDistance(km),
      directions: [
        { id: 'real', degrees: real, label: t(`atlasPage.comparison.compass.${compassPoint(real)}`) },
        ...(drawn === null ? [] : [{ id: 'drawn', degrees: drawn, label: t(`atlasPage.comparison.side.${compassPoint(drawn)}`) }]),
      ],
    }
  })
  .sort((a, b) => a.km - b.km))
</script>

<template>
  <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
    <DistanceMap
      class="lg:sticky lg:top-6"
      :territories="territories"
      :reference="reference"
      :selected="selected"
      :name-of="nameOf"
      @select="emit('select', $event)"
    />

    <div class="min-w-0 overflow-x-auto">
      <table class="table table-sm max-sm:[&_:is(td,th)]:px-1 max-sm:[&_thead_th]:whitespace-normal">
        <thead>
          <tr>
            <th scope="col">
              {{ t('atlasPage.comparison.territory') }}
            </th>
            <th
              scope="col"
              class="text-right"
            >
              {{ t('atlasPage.measures.distance') }}
            </th>
            <th
              scope="col"
              class="text-center"
            >
              {{ t('atlasPage.comparison.realDirection') }}
            </th>
            <th
              scope="col"
              class="text-center"
            >
              {{ t('atlasPage.comparison.drawnDirection') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.code"
            class="cursor-pointer hover:bg-base-200"
            :class="{ 'bg-base-200': row.code === selected?.code }"
            @click="emit('select', row.code)"
          >
            <th
              scope="row"
              class="font-normal text-base-content"
            >
              <button
                type="button"
                class="cursor-pointer text-left"
                :class="{ 'font-semibold': row.code === selected?.code }"
                :aria-current="row.code === selected?.code ? 'true' : undefined"
              >
                {{ row.name }}
              </button>
            </th>
            <td class="text-right whitespace-nowrap tabular-nums">
              {{ row.distance }}
            </td>
            <td
              v-for="direction in row.directions"
              :key="direction.id"
              class="text-center"
            >
              <i
                class="ri-arrow-up-line inline-block text-lg leading-none"
                :style="{ transform: `rotate(${direction.degrees}deg)` }"
                aria-hidden="true"
              />
              <span class="sr-only">{{ direction.label }}</span>
            </td>
            <td
              v-if="row.directions.length === 1"
              class="text-center text-base-content/70"
            >
              {{ t('atlasPage.territories.missing') }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
