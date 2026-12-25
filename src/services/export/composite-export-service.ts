import type { CanvasDimensions, CompositeProjectionConfig, ConfigMetadata, EditorState, ProjectionParameters, TerritoryConfig } from '@atlas-composer/specification'
import type { I18nValue } from '#types'
import type { BorderRule } from '@/core/atlases/border-rule'
import type { CompositionProposal } from '@/core/territories/proposal'
import type { CompositeProjection } from '@/services/projection/composite-projection'
import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import type { ProjectionParameterProvider } from '@/types/projection-parameters'
import { PROJECTION_PARAMETER_KEYS, SPECIFICATION_VERSION } from '@atlas-composer/specification'
import packageJson from '#package'
import { projectionRegistry } from '@/core/projections/registry'

const APP_VERSION = `Atlas composer v${packageJson.version === '0.0.0' ? '1.0' : packageJson.version}`

function roundNumber(n: number | undefined, decimals = 6): number {
  if (n === undefined)
    return 0
  return Math.round(n * 10 ** decimals) / 10 ** decimals
}

function roundTuple2(
  arr: [number, number] | number[] | undefined,
  decimals = 6,
): [number, number] {
  if (!arr || arr.length < 2)
    return [0, 0]
  return [roundNumber(arr[0], decimals), roundNumber(arr[1], decimals)]
}

function roundTuple4(
  arr: [number, number, number, number] | number[] | undefined,
  decimals = 6,
): [number, number, number, number] {
  if (!arr || arr.length < 4)
    return [0, 0, 0, 0]
  return [
    roundNumber(arr[0], decimals),
    roundNumber(arr[1], decimals),
    roundNumber(arr[2], decimals),
    roundNumber(arr[3], decimals),
  ]
}

function roundBounds(
  bounds: [[number, number], [number, number]],
  decimals = 6,
): [[number, number], [number, number]] {
  return [
    [roundNumber(bounds[0][0], decimals), roundNumber(bounds[0][1], decimals)],
    [roundNumber(bounds[1][0], decimals), roundNumber(bounds[1][1], decimals)],
  ]
}

// The state of the editor beside the active territories: the entries that are not active, with their parameters in the parameter provider
// of the export, the box traced for the main map, the zones that come from a preset's layout, the proposal, the rule of the borders and the state that Reset all returns to
export interface EditorExport {
  uncheckedCodes: ReadonlySet<TerritoryCode>
  tracedMainMap?: { code: TerritoryCode, bounds: [[number, number], [number, number]] }
  layoutZoneCodes: readonly TerritoryCode[]
  presetId: PresetId | null
  proposal: CompositionProposal | null
  borders: BorderRule
  reference: {
    codes: ReadonlySet<TerritoryCode>
    parameterProvider: ProjectionParameterProvider
    referenceScale: number
    canvasDimensions: CanvasDimensions
  }
}

type ExportedSubProjections = ReturnType<CompositeProjection['exportConfig']>['subProjections']

function territoryConfigs(subProjections: ExportedSubProjections, parameterProvider: ProjectionParameterProvider): TerritoryConfig[] {
  return subProjections.map((subProj): TerritoryConfig => {
    const definition = projectionRegistry.get(subProj.projectionType)
    if (!definition) {
      throw new Error(`Territory ${subProj.territoryCode}: unknown projection '${subProj.projectionType}'`)
    }

    const allParams = parameterProvider.getExportableParameters(subProj.territoryCode)
    const { translateOffset, pixelClipExtent } = allParams
    const { rotate, center, parallels } = subProj
    const parameters: Record<string, unknown> = { ...allParams, rotate, center, parallels }
    const projectionParameters = Object.fromEntries(PROJECTION_PARAMETER_KEYS
      .filter(key => parameters[key] !== undefined)
      .map(key => [key, parameters[key]])) as ProjectionParameters

    return {
      code: subProj.territoryCode,
      name: subProj.territoryName,
      projection: {
        id: definition.id,
        family: definition.family,
        parameters: projectionParameters,
      },
      layout: {
        translateOffset: roundTuple2(translateOffset ?? subProj.translateOffset),
        ...(pixelClipExtent && { pixelClipExtent: roundTuple4(pixelClipExtent) }),
      },
      ...(subProj.bounds && { bounds: roundBounds(subProj.bounds) }),
    }
  })
}

// The unchecked territories and the reference go through the writing of the active territories, by other providers on the same composite
function editorState(compositeProjection: CompositeProjection, parameterProvider: ProjectionParameterProvider, editor: EditorExport): EditorState {
  const { uncheckedCodes, tracedMainMap, layoutZoneCodes, presetId, proposal, borders, reference } = editor
  const uncheckedTerritories = territoryConfigs(
    compositeProjection.exportConfig({ activeTerritoryProvider: { getActiveTerritoryCodes: () => uncheckedCodes }, parameterProvider }).subProjections,
    parameterProvider,
  )
  const referenceTerritories = territoryConfigs(
    compositeProjection.exportConfig({ activeTerritoryProvider: { getActiveTerritoryCodes: () => reference.codes }, parameterProvider: reference.parameterProvider }).subProjections,
    reference.parameterProvider,
  )

  return {
    ...(uncheckedTerritories.length > 0 && { uncheckedTerritories }),
    ...(tracedMainMap && { tracedMainMap: { code: tracedMainMap.code, bounds: roundBounds(tracedMainMap.bounds) } }),
    ...(proposal && { proposal: { codes: [...proposal.codes], additions: [...proposal.additions], arrangement: proposal.arrangement, scaleMode: proposal.scaleMode, reasons: Object.fromEntries(Object.entries(proposal.reasons).flatMap(([code, reason]) => reason ? [[code, reason]] : [])) } }),
    reference: { referenceScale: reference.referenceScale, canvasDimensions: { ...reference.canvasDimensions }, territories: referenceTerritories },
    ...(layoutZoneCodes.length > 0 && { layoutZones: [...layoutZoneCodes] }),
    ...(presetId && { presetId }),
    ...(borders !== 'de-facto' && { borders }),
  }
}

export class CompositeExportService {
  static exportToJSON(
    compositeProjection: CompositeProjection,
    atlasId: AtlasId,
    atlasName: I18nValue,
    parameterProvider: ProjectionParameterProvider,
    referenceScale: number,
    canvasDimensions: CanvasDimensions,
    editor?: EditorExport,
    notes?: string,
  ): CompositeProjectionConfig {
    const territories = territoryConfigs(compositeProjection.exportConfig().subProjections, parameterProvider)

    const metadata: ConfigMetadata = {
      atlasId,
      atlasName,
      exportDate: new Date().toISOString(),
      createdWith: APP_VERSION,
      ...(notes && { notes }),
    }

    return {
      version: SPECIFICATION_VERSION,
      metadata,
      referenceScale,
      canvasDimensions,
      territories: territories as CompositeProjectionConfig['territories'],
      ...(editor && { editor: editorState(compositeProjection, parameterProvider, editor) }),
    }
  }
}
