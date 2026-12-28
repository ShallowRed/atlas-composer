import type { Ref } from 'vue'
import type { AtlasFrame, AtlasViewId } from '@/core/atlas-views'
import type { MapMeasures, TerritoryMeasure } from '@/core/measures'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { hasOneScale, isSameScale, sharedInsetScale } from '@/core/atlas-views'
import { distanceKm, presenceOf, scalesOf } from '@/core/measures'
import { compassPoint, initialBearing } from '@/core/measures/directions'

// What the page of an atlas says of its map and of each territory
export function useAtlasFacts(measures: Ref<MapMeasures>, frames: Ref<readonly AtlasFrame[]>, nameOf: (code: string) => string) {
  const { t, te, locale } = useI18n()
  const format = (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale.value, options).format(value)
  const round = (value: number) => format(value, { maximumSignificantDigits: 2 })

  const reference = computed(() => measures.value.territories.find(({ code }) => code === measures.value.referenceCode)!)
  // The name with its article, in the middle of a sentence
  const referenceName = computed(() => {
    const key = `atlasPage.references.${reference.value.code}`
    return te(key) ? t(key) : nameOf(reference.value.code)
  })

  // French merges « de » with the article
  const ofReference = computed(() => locale.value === 'fr'
    ? `de ${referenceName.value}`.replace(/^de le /, 'du ').replace(/^de les /, 'des ')
    : referenceName.value)

  function scaleText(scale: number): string {
    if (isSameScale(scale)) {
      return t('atlasPage.scales.same')
    }
    return scale > 1 ? t('atlasPage.scales.larger', { value: round(scale) }) : t('atlasPage.scales.smaller', { value: round(1 / scale) })
  }

  // Three significant digits: the area comes from generalized outlines
  const areaText = ({ areaKm2 }: TerritoryMeasure) => t('atlasPage.facts.areaValue', { value: format(areaKm2, { maximumSignificantDigits: 3 }) })
  const distanceOf = ({ centroid }: TerritoryMeasure) => distanceKm(reference.value.centroid, centroid)
  const distanceText = (territory: TerritoryMeasure) => t('atlasPage.facts.distanceValue', { value: round(distanceOf(territory)) })

  function drawingText(territory: TerritoryMeasure): string {
    const scales = scalesOf(territory, reference.value)
    const names = { reference: referenceName.value, ofReference: ofReference.value }
    if (scales.length === 0) {
      return t('atlasPage.facts.missing')
    }
    const texts = [...new Set(scales.map(scaleText))]
    if (texts.length === 1) {
      return isSameScale(scales[0]!) ? t('atlasPage.facts.sameScale', names) : t('atlasPage.facts.drawn', { scale: texts[0], ...names })
    }
    if (isSameScale(scales.at(-1)!)) {
      return t('atlasPage.facts.inset', { scale: texts[0], ...names })
    }
    // Two insets smaller than the reference say so once: 1.9 and 16 times smaller
    const list = new Intl.ListFormat(locale.value, { type: 'conjunction' })
    const areSmaller = scales.every(scale => scale < 1)
    return t('atlasPage.facts.frames', {
      scales: areSmaller ? t('atlasPage.scales.smaller', { value: list.format([...scales].sort((a, b) => b - a).map(scale => round(1 / scale))) }) : list.format(texts),
      ...names,
    })
  }

  function factsOf(territory: TerritoryMeasure): string[] {
    if (territory === reference.value) {
      return [areaText(territory), t('atlasPage.facts.reference')]
    }
    const direction = t(`atlasPage.facts.compass.${compassPoint(initialBearing(reference.value.centroid, territory.centroid))}`)
    return [
      areaText(territory),
      drawingText(territory),
      ...presenceOf(territory.shownShare) === 'partial'
        ? [t('atlasPage.facts.shown', { share: format(territory.shownShare, { style: 'percent', maximumFractionDigits: 0 }) })]
        : [],
      t('atlasPage.facts.distance', { distance: distanceText(territory), direction }),
    ]
  }

  function mapSummary(): string {
    const insetScale = sharedInsetScale(frames.value)
    if (insetScale !== null && insetScale > 1) {
      return t('atlasPage.summary.insets', { value: round(insetScale) })
    }
    const insets = frames.value.filter(({ isReference, isCrowded }) => !isReference && !isCrowded).sort((a, b) => a.scale - b.scale)
    const smallest = insets[0]
    const largest = insets.at(-1)
    const extremes = [
      ...largest && largest.scale > 1 && !isSameScale(largest.scale) ? [largest] : [],
      ...smallest && smallest.scale < 1 && !isSameScale(smallest.scale) ? [smallest] : [],
    ].map(({ leadCode, scale }) => t('atlasPage.summary.extreme', { name: nameOf(leadCode), scale: scaleText(scale) }))
    return extremes.length > 0
      ? t('atlasPage.summary.scales', { extremes: extremes.join(', '), reference: referenceName.value })
      : t('atlasPage.summary.oneScale')
  }

  function summaryOf(view: AtlasViewId): string {
    if (view === 'map') {
      return mapSummary()
    }
    if (view === 'scale') {
      return hasOneScale(frames.value) ? t('atlasPage.summary.sameSizes') : t('atlasPage.summary.trueSizes', { ofReference: ofReference.value })
    }
    const farthest = measures.value.territories
      .filter(territory => territory.frames.length > 0)
      .reduce((a, b) => distanceOf(b) > distanceOf(a) ? b : a)
    return t('atlasPage.summary.farthest', { ofReference: ofReference.value, name: nameOf(farthest.code), distance: distanceText(farthest) })
  }

  return { reference, scaleText, areaText, distanceText, factsOf, summaryOf }
}
