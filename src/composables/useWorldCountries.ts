import type { AtlasConfigError, GeoDataError, JsonFileError } from '@/core/types/errors'
import { ref, shallowRef } from 'vue'
import { useGeoDataStore } from '@/stores/geoData'

// The countries of the world, which a page loads when it draws them
export function useWorldCountries() {
  const geoDataStore = useGeoDataStore()

  const world = shallowRef<GeoJSON.FeatureCollection | null>(null)
  const isLoading = ref(false)
  const error = ref<AtlasConfigError | JsonFileError | GeoDataError | null>(null)

  async function load(): Promise<void> {
    if (world.value || isLoading.value) {
      return
    }
    isLoading.value = true
    error.value = null
    const result = await geoDataStore.worldCountries()
    isLoading.value = false
    if (result.ok) {
      world.value = result.value
    }
    else {
      error.value = result.error
    }
  }

  return { world, isLoading, error, load }
}
