import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { ImportError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { AtlasId } from '@/types/branded'
import { getAtlasConfig, getAtlasConfigPath } from '@/core/atlases/registry'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { ok } from '@/core/types/result'
import { isZoneCode } from '@/core/zones'
import { readCompositionFile } from './composite-config'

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

/**
 * Gives the JSON text of a file, unless the editor would refuse to reopen it, for example when a placement gives NaN, which JSON writes as null.
 */
export function reopenableText(file: CompositeProjectionConfig): Result<string, ImportError> {
  const text = JSON.stringify(file)
  const read = readCompositionFile(JSON.parse(text), { atlasConfig: getAtlasConfig(file.metadata.atlasId as AtlasId), canvasDimensions: DEFAULT_CANVAS_DIMENSIONS })
  return read.ok ? ok(text) : read
}
