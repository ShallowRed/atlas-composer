import type { ComputedRef, Ref } from 'vue'
import type { ProjInspection, ProjTerritoryInspection } from '@/core/examples'
import type { PresetId } from '@/types/branded'
import { computed, ref, watch } from 'vue'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { renderProjInspection } from '@/services/rendering/proj-inspector'

export function useProjInspector(presetId: Ref<PresetId>) {
  const {
    source,
    localizedLabels,
    projectionLabels,
    isLoading,
    error,
  } = usePresetPreviewSource(presetId)

  const selectedCode = ref('')

  const inspection: ComputedRef<ProjInspection | null> = computed(() =>
    source.value
      ? renderProjInspection(source.value.config, source.value.territories, localizedLabels.value, projectionLabels.value)
      : null,
  )

  watch(inspection, (next) => {
    if (!next || next.territories.length === 0) {
      selectedCode.value = ''
      return
    }
    if (!next.territories.some(territory => territory.code === selectedCode.value)) {
      selectedCode.value = next.territories[0]!.code
    }
  }, { immediate: true })

  const selectedTerritory: ComputedRef<ProjTerritoryInspection | null> = computed(() =>
    inspection.value?.territories.find(territory => territory.code === selectedCode.value) ?? null,
  )

  function selectTerritory(code: string) {
    if (inspection.value?.territories.some(territory => territory.code === code)) {
      selectedCode.value = code
    }
  }

  return {
    inspection,
    selectedCode,
    selectedTerritory,
    selectTerritory,
    isLoading,
    error,
  }
}
