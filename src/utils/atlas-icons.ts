import type { AtlasId } from '@/types/branded'

const ATLAS_FLAGS: Record<string, string> = {
  'france': '🇫🇷',
  'portugal': '🇵🇹',
  'spain': '🇪🇸',
  'europe': '🇪🇺',
  'africa': '🌍',
  'africa-claimed': '🌍',
  'macaronesia': '🏝️',
  'usa': '🇺🇸',
  'netherlands': '🇳🇱',
  'norway': '🇳🇴',
  'japan': '🇯🇵',
  'ecuador': '🇪🇨',
  'chile': '🇨🇱',
  'malaysia': '🇲🇾',
  'new-zealand': '🇳🇿',
  'south-africa': '🇿🇦',
  'brazil': '🇧🇷',
  'fiji': '🇫🇯',
  'equatorial-guinea': '🇬🇶',
  'kiribati': '🇰🇮',
  'united-kingdom': '🇬🇧',
  'denmark': '🇩🇰',
  'south-west-indian-ocean': '🏝️',
  'pacific': '🏝️',
  'world': '🌍',
}

export function getAtlasFlag(atlasId: AtlasId): string | undefined {
  return ATLAS_FLAGS[atlasId]
}
