import type { Ref } from 'vue'
import type { TerritoryMeasure, TerritoryOutline } from '@/core/measures'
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

  // The zone that draws a territory together with others, and that no inset enlarges
  const crowdedZones = computed(() => {
    const zoneCodes = new Set(measures.value?.gathered.map(({ frameCode }) => frameCode).filter(isZoneCode))
    for (const { frames } of territories.value) {
      if (frames.length > 1) {
        frames.forEach(({ code }) => zoneCodes.delete(code))
      }
    }
    return zoneCodes
  })
  const isInCrowd = (territory: TerritoryMeasure) => territory.frames.some(({ code }) => crowdedZones.value.has(code))

  // A chosen reference that another map leaves out gives way to the one of this map
  const chosenReferenceCode = shallowRef<string>()
  const defaultReference = computed(() => territories.value.find(({ code }) => code === measures.value?.referenceCode))
  const references = computed(() => territories.value
    .filter(territory => territory === defaultReference.value || (territory.frames.length > 0 && !isInCrowd(territory))))
  const reference = computed(() => references.value.find(({ code }) => code === chosenReferenceCode.value) ?? defaultReference.value)

  const chosenCode = shallowRef<string>()
  const selected = computed(() => territories.value.find(({ codes }) => chosenCode.value !== undefined && codes.includes(chosenCode.value))
    ?? mostRescaled(territories.value.filter(territory => !isInCrowd(territory)), reference.value))

  // The territories to set against the reference: those of a crowded zone would be too many
  const compared = computed(() => territories.value
    .filter(territory => territory !== reference.value && (territory === selected.value || !isInCrowd(territory))))

  // Each outline is drawn once per map, when it first shows, with the part of the territory that its frame of largest scale draws
  const outlinesByCode = computed(() => {
    const contours = new Map(source.value?.territories.features.map(feature => [feature.properties.code, feature]))
    const drawn = new Map<string, TerritoryOutline>()
    return (code: string) => {
      const contour = contours.get(code)
      if (contour && !drawn.has(code)) {
        drawn.set(code, territoryOutline(contour, territories.value.find(territory => territory.code === code)?.frames[0]?.part))
      }
      return drawn.get(code)
    }
  })
  const outlineOf = (code: string) => outlinesByCode.value(code)

  function select(code: string) {
    chosenCode.value = code
  }

  function selectReference(code: string) {
    chosenReferenceCode.value = code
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
    const listed = territories.value.filter(territory => !isInCrowd(territory))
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
    return [...crowdedZones.value].map(code => ({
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

  return { scene, measures, reference, references, selectReference, selected, select, compared, outlineOf, groups, zones, nameOf, layoutSource, isLoading, error }
}
