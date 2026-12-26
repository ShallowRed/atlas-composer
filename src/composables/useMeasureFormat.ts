import { useI18n } from 'vue-i18n'

export function useMeasureFormat() {
  const { t, locale } = useI18n()
  const format = (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale.value, options).format(value)

  const roundScale = (scale: number) => Number(scale.toFixed(scale < 2 ? 2 : 1))
  const formatScale = (scale: number) => t('atlasPage.measures.scaleValue', { value: format(roundScale(scale), { maximumFractionDigits: 2 }) })

  function formatScales(scales: readonly number[]): string {
    const texts = [...new Set(scales.map(formatScale))]
    return new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(texts)
  }

  // Three significant digits: the area comes from generalized outlines
  const formatArea = (areaKm2: number) => t('atlasPage.measures.areaValue', { value: format(areaKm2, { maximumSignificantDigits: 3 }) })
  const formatFactor = (factor: number) => format(factor, { maximumSignificantDigits: 2 })
  const formatShare = (share: number) => format(share, { style: 'percent', maximumFractionDigits: 0 })
  const formatDistance = (km: number) => t('atlasPage.measures.distanceValue', { value: format(km, { maximumSignificantDigits: 2 }) })

  return { roundScale, formatScale, formatScales, formatArea, formatFactor, formatShare, formatDistance }
}
