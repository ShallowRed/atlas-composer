import type { TerritoryMeasure } from '@/core/measures'
import { useI18n } from 'vue-i18n'
import { distanceKm, presenceOf } from '@/core/measures'

export function useAtlasFacts() {
  const { t, locale } = useI18n()
  const format = (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale.value, options).format(value)

  const kilometers = (value: number) => t('atlasPage.facts.distanceValue', { value: format(value, { maximumSignificantDigits: 2 }) })
  const distanceText = (from: TerritoryMeasure, to: TerritoryMeasure) => kilometers(distanceKm(from.centroid, to.centroid))
  // Three significant digits: the area comes from generalized outlines
  const areaText = ({ areaKm2 }: TerritoryMeasure) => t('atlasPage.facts.areaValue', { value: format(areaKm2, { maximumSignificantDigits: 3 }) })

  function factsOf(territory: TerritoryMeasure): string[] {
    const presence = territory.frames.length === 0 ? 'missing' : presenceOf(territory.shownShare)
    return [
      areaText(territory),
      ...presence === 'missing' ? [t('atlasPage.facts.missing')] : [],
      ...presence === 'partial' ? [t('atlasPage.facts.shown', { share: format(territory.shownShare, { style: 'percent', maximumFractionDigits: 0 }) })] : [],
    ]
  }

  return { areaText, distanceText, kilometers, factsOf }
}
