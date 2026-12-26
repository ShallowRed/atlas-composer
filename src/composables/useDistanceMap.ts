import type { MaybeRefOrGetter } from 'vue'
import type { TerritoryMeasure } from '@/core/measures'
import { computed, toValue } from 'vue'
import { useWorldCountries } from '@/composables/useWorldCountries'
import { distanceMapReachKm, placeTerritories, renderDistanceMap } from '@/services/rendering/distance-map'

// The world around the reference, drawn at the size of its place
export function useDistanceMap(
  reference: MaybeRefOrGetter<TerritoryMeasure>,
  territories: MaybeRefOrGetter<readonly TerritoryMeasure[]>,
  nameOf: (code: string) => string,
  side: MaybeRefOrGetter<number>,
) {
  const { world, error, load } = useWorldCountries()

  const reachKm = computed(() => distanceMapReachKm(toValue(reference), toValue(territories)))
  // A choice of territory leaves the background as it is
  const map = computed(() => world.value && toValue(side) > 0
    ? renderDistanceMap(world.value, toValue(reference).centroid, reachKm.value, toValue(side))
    : null)
  const places = computed(() => map.value
    ? placeTerritories(map.value, [toValue(reference), ...toValue(territories)].map(({ code, centroid }) => ({ code, centroid, text: nameOf(code) })))
    : [])

  return { map, places, error, load }
}
