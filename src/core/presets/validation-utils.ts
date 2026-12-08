import type { ValidationError } from '@atlas-composer/specification'
import type { PresetIssue } from '@/core/types/errors'
import { logger } from '@/utils/logger'

const debug = logger.presets.validator

function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

export function schemaIssues(errors: ValidationError[]): PresetIssue[] {
  debug('Refused by the schema: %O', errors)
  return errors.map(({ code, path }) => ({ code: `PRESET_SCHEMA_${code}` as const, path: path || '/' }))
}

export function projectionIdIssue(projectionId: unknown, territory: string | null): PresetIssue | null {
  return isNonEmptyString(projectionId) ? null : { code: 'PRESET_PROJECTION_ID_INVALID', territory }
}
