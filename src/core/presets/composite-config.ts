import type { CanvasDimensions, CompositeProjectionConfig } from '@atlas-composer/specification'
import type { DeprecatedPositioning, Positioning } from '@/core/positioning'
import type { ProjectionFamilyType } from '@/core/projections/types'
import type { ImportError, PresetIssue } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import type { AtlasConfig } from '@/types/atlas'
import { DEFAULT_REFERENCE_SCALE, PROJECTION_FAMILIES, validateConfig } from '@atlas-composer/specification'
import { convertPositioning, replaceDeprecatedPositioning } from '@/core/positioning'
import { PROPOSED_PROJECTION_IDS } from '@/core/projections/defaults'
import { projectionRegistry } from '@/core/projections/registry'
import { knownProposalOptions } from '@/core/territories/proposal'
import { err, ok } from '@/core/types/result'
import { schemaIssues } from './validation-utils'

export interface CompositeConfigContext {
  atlasConfig: AtlasConfig
  canvasDimensions: CanvasDimensions
}

// The largest composition file that the editor reads, from a file or from a link
export const MAX_COMPOSITION_FILE_SIZE_IN_MB = 10

type RawObject = Record<string, unknown>

const FAMILIES: ReadonlySet<unknown> = new Set(PROJECTION_FAMILIES)

function isObject(value: unknown): value is RawObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasTerritoryObjects(raw: unknown): raw is RawObject & { territories: RawObject[] } {
  return isObject(raw) && Array.isArray(raw.territories) && raw.territories.every(isObject)
}

function projectionIdOf(territory: RawObject): string | undefined {
  const id = isObject(territory.projection) ? territory.projection.id : undefined
  return typeof id === 'string' ? id : undefined
}

function withoutUndefined(object: RawObject): RawObject {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined))
}

// projectionId and zoomLevel are parameters of the application that earlier exports wrote
function readParameters(parameters: RawObject, family: ProjectionFamilyType, atlasCenter?: [number, number]): RawObject {
  const { projectionId: _projectionId, zoomLevel: _zoomLevel, ...rest } = parameters
  const atlasPositioning: Positioning = atlasCenter ? { center: atlasCenter } : {}
  const converted = replaceDeprecatedPositioning(rest as RawObject & DeprecatedPositioning & Positioning, family, atlasPositioning)
  const positioning = converted.rotate === undefined && converted.center === undefined && atlasCenter
    ? convertPositioning(atlasPositioning, family)
    : {}
  return withoutUndefined({ ...converted, ...positioning })
}

function readLayout(layout: RawObject): RawObject {
  const { pixelClipExtent, ...rest } = layout
  return pixelClipExtent === null ? rest : layout
}

function readTerritory(territory: RawObject, { atlasConfig }: CompositeConfigContext): RawObject {
  const { projection, layout } = territory
  const definition = projectionRegistry.get(projectionIdOf(territory) ?? '')
  if (!isObject(projection) || !definition) {
    return territory
  }

  const atlasCenter = atlasConfig.compositeTerritories?.territories.find(t => t.code === territory.code)?.center
  return {
    ...territory,
    projection: {
      ...projection,
      family: FAMILIES.has(projection.family) ? projection.family : definition.family,
      ...(isObject(projection.parameters) && { parameters: readParameters(projection.parameters, definition.family, atlasCenter) }),
    },
    ...(isObject(layout) && { layout: readLayout(layout) }),
  }
}

function validate(config: unknown): Result<CompositeProjectionConfig, PresetIssue[]> {
  const { valid, errors } = validateConfig(config)
  return valid ? ok(config as CompositeProjectionConfig) : err(schemaIssues(errors))
}

function territoryObjects(value: unknown): RawObject[] {
  return Array.isArray(value) ? value.filter(isObject) : []
}

function unknownProjections(territories: readonly RawObject[]): PresetIssue[] {
  return territories.flatMap((territory): PresetIssue[] => {
    const projectionId = projectionIdOf(territory)
    return projectionId !== undefined && !projectionRegistry.get(projectionId)
      ? [{ code: 'PRESET_PROJECTION_UNKNOWN', territory: typeof territory.code === 'string' ? territory.code : null, projectionId }]
      : []
  })
}

function readTerritories(value: unknown, context: CompositeConfigContext): unknown {
  return Array.isArray(value) ? value.map(territory => isObject(territory) ? readTerritory(territory, context) : territory) : value
}

// An arrangement or a scale mode that the editor does not offer takes its first option, and a reason that it does not give is dropped
function readProposal(proposal: RawObject): RawObject {
  const { arrangement, scaleMode, reasons } = proposal
  return {
    ...proposal,
    ...knownProposalOptions(arrangement, scaleMode),
    ...(isObject(reasons) && { reasons: Object.fromEntries(Object.entries(reasons).filter(([, reason]) => typeof reason === 'string' && Object.hasOwn(PROPOSED_PROJECTION_IDS, reason))) }),
  }
}

// The territories of the editor state go through the steps of the territories of the file
function readEditor(editor: RawObject, context: CompositeConfigContext): RawObject {
  const { uncheckedTerritories, reference, proposal } = editor
  return {
    ...editor,
    ...(uncheckedTerritories !== undefined && { uncheckedTerritories: readTerritories(uncheckedTerritories, context) }),
    ...(isObject(reference) && { reference: { ...reference, territories: readTerritories(reference.territories, context) } }),
    ...(isObject(proposal) && { proposal: readProposal(proposal) }),
  }
}

/**
 * Reads a composite configuration of the specification, and the deprecated forms
 * of the files that earlier versions of the application exported.
 */
export function readCompositeConfig(raw: unknown, context: CompositeConfigContext): Result<CompositeProjectionConfig, PresetIssue[]> {
  if (!hasTerritoryObjects(raw)) {
    return validate(raw)
  }

  const editor = isObject(raw.editor) ? raw.editor : undefined
  const issues = unknownProjections([
    ...raw.territories,
    ...territoryObjects(editor?.uncheckedTerritories),
    ...territoryObjects(isObject(editor?.reference) ? editor.reference.territories : undefined),
  ])
  if (issues.length > 0) {
    return err(issues)
  }

  return validate({
    ...raw,
    referenceScale: raw.referenceScale ?? DEFAULT_REFERENCE_SCALE,
    canvasDimensions: raw.canvasDimensions ?? context.canvasDimensions,
    territories: raw.territories.map(territory => readTerritory(territory, context)),
    ...(editor && { editor: readEditor(editor, context) }),
  })
}

function checkAtlasCompatibility(
  config: CompositeProjectionConfig,
  currentAtlasId: string,
): Result<void, ImportError> {
  const importedAtlasId = config.metadata.atlasId
  return importedAtlasId === currentAtlasId
    ? ok(undefined)
    : err({ code: 'IMPORT_ATLAS_MISMATCH', importedAtlasId, currentAtlasId })
}

/**
 * Reads a composition file for the atlas of the context, and refuses a file of another atlas.
 */
export function readCompositionFile(value: unknown, context: CompositeConfigContext): Result<CompositeProjectionConfig, ImportError> {
  const read = readCompositeConfig(value, context)
  if (!read.ok) {
    return err({ code: 'IMPORT_INVALID', issues: read.error })
  }

  const compatibility = checkAtlasCompatibility(read.value, context.atlasConfig.id)
  return compatibility.ok ? read : compatibility
}
