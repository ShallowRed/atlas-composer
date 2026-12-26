import type { Ref } from 'vue'
import type { TerritoryMeasure } from '@/core/measures'
import type { AtlasId, PresetId } from '@/types/branded'
import { computed, shallowRef } from 'vue'
import { useLocalizedName } from '@/composables/useLocalizedName'
import { useMeasureFormat } from '@/composables/useMeasureFormat'
import { usePresetPreviewSource } from '@/composables/usePresetPreviewSource'
import { getAtlasBehavior, getAtlasSpecificConfig, isAtlasLoaded } from '@/core/atlases/registry'
import { mostRescaled, scalesOf } from '@/core/measures'
import { isZoneCode } from '@/core/zones'
import { measureTerritories, territoryOutline } from '@/services/rendering/territory-measures'

// A group of the atlas file with the territories measured on the map
export interface TerritoryGroup {
  id: string
  label: string
  territories: TerritoryMeasure[]
}

// What the page of an atlas shows of a preset
export function useAtlasPage(atlasId: Ref<AtlasId>, presetId: Ref<PresetId | undefined>) {
  const { localize } = useLocalizedName()
  const { formatScale } = useMeasureFormat()
  const { source, scene: preview, localizedLabels, isLoading, error } = usePresetPreviewSource(presetId)

  const nameOf = (code: string) => localizedLabels.value.get(code) ?? code

  const measures = computed(() => source.value && measureTerritories(source.value.config, source.value.territories))
  const territories = computed(() => measures.value?.territories ?? [])
  const reference = computed(() => territories.value.find(({ code }) => code === measures.value?.referenceCode))

  const isInZone = (territory: TerritoryMeasure) => territory.frames.some(({ code }) => isZoneCode(code))

  const chosenCode = shallowRef<string>()
  const selected = computed(() => territories.value.find(({ codes }) => chosenCode.value !== undefined && codes.includes(chosenCode.value))
    ?? mostRescaled(territories.value.filter(territory => !isInZone(territory)), reference.value))

  const selectedOutline = computed(() => {
    const contour = source.value?.territories.features.find(({ properties }) => properties.code === selected.value?.code)
    return contour && territoryOutline(contour)
  })

  function select(code: string) {
    chosenCode.value = code
  }

  // Each frame carries the measured scale of its largest territory
  const scene = computed(() => {
    if (!preview.value) {
      return null
    }
    const largestFirst = [...territories.value].sort((a, b) => b.areaKm2 - a.areaKm2)
    return {
      ...preview.value,
      frames: preview.value.frames.map((frame) => {
        const largest = largestFirst.find(({ frames }) => frames.some(({ code }) => frame.codes.includes(code)))
        const scale = largest && scalesOf(largest, reference.value)[largest.frames.findIndex(({ code }) => frame.codes.includes(code))]
        return { ...frame, subtitle: scale === undefined ? '' : formatScale(scale) }
      }),
    }
  })

  // The groups that the registry names for the atlas, then the territories that none of them holds
  const groups = computed((): TerritoryGroup[] => {
    const listed = territories.value.filter(territory => !isInZone(territory))
    const setId = getAtlasBehavior(atlasId.value)?.collectionSets?.territoryManager
    const collections = setId && isAtlasLoaded(atlasId.value)
      ? getAtlasSpecificConfig(atlasId.value).territoryCollections?.[setId]?.collections ?? []
      : []
    const grouped = collections.map(({ id, label, codes }) => ({
      id,
      label: localize(label),
      territories: listed.filter(({ code }) => codes === '*' || codes.includes(code)),
    }))
    const held = new Set(grouped.flatMap(group => group.territories))
    return [...grouped, { id: 'others', label: '', territories: listed.filter(territory => !held.has(territory)) }]
      .filter(group => group.territories.length > 0)
  })

  // The territories drawn together in the frame of a zone, such as the countries of the European continent
  const zones = computed((): TerritoryGroup[] => {
    const codes = [...new Set(territories.value.filter(isInZone).map(({ frames }) => frames[0]!.code))]
    return codes.map(code => ({
      id: code,
      label: nameOf(code),
      territories: territories.value
        .filter(({ frames }) => frames[0]?.code === code)
        .sort((a, b) => nameOf(a.code).localeCompare(nameOf(b.code))),
    }))
  })

  // The file of another library that the layout comes from, such as d3-composite-projections/conicConformalEurope.js
  const layoutSource = computed(() => {
    const layout = source.value?.config.metadata?.source
    return typeof layout === 'string' ? layout : undefined
  })

  return { scene, measures, reference, selected, selectedOutline, select, groups, zones, nameOf, layoutSource, isLoading, error }
}
