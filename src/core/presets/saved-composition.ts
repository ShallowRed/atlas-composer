import type { AtlasId } from '@/types/branded'
import { getAtlasConfigPath } from '@/core/atlases/registry'
import { isZoneCode } from '@/core/zones'

const SAVED_COMPOSITION_MAX_AGE_DAYS = 30
const DAY = 24 * 60 * 60 * 1000

// The text that the browser storage keeps, before the load of its atlas; date is the time of its last writing
export type ParsedSavedComposition
  = | { state: 'expired' }
    | { state: 'unreadable', atlasId: AtlasId | null, date: number | null }
    | { state: 'readable', value: unknown, atlasId: AtlasId, date: number, tracedZoneCount: number }

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  }
  catch {
    return null
  }
}

function member(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined
}

function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

// The zones of the file, active or unchecked, that no layout of the registry gives
function countTracedZones(value: unknown): number {
  const editor = member(value, 'editor')
  const layoutZones = items(member(editor, 'layoutZones'))
  return [...items(member(value, 'territories')), ...items(member(editor, 'uncheckedTerritories'))]
    .map(territory => member(territory, 'code'))
    .filter(code => typeof code === 'string' && isZoneCode(code) && !layoutZones.includes(code))
    .length
}

/**
 * Sorts the text of a saved composition. The age is judged first: a composition past its age is expired, readable or not.
 */
export function parseSavedComposition(text: string, now: number): ParsedSavedComposition {
  const value = parseJson(text)
  const metadata = member(value, 'metadata')

  const exportDate = member(metadata, 'exportDate')
  const time = typeof exportDate === 'string' ? Date.parse(exportDate) : Number.NaN
  const date = Number.isNaN(time) ? null : time
  if (date !== null && now - date > SAVED_COMPOSITION_MAX_AGE_DAYS * DAY) {
    return { state: 'expired' }
  }

  const code = member(metadata, 'atlasId')
  const atlasId = typeof code === 'string' && getAtlasConfigPath(code as AtlasId) ? code as AtlasId : null
  if (date === null || atlasId === null) {
    return { state: 'unreadable', atlasId, date }
  }
  return { state: 'readable', value, atlasId, date, tracedZoneCount: countTracedZones(value) }
}
