import type { AxisControl } from '@/core/parameters'
import type { ProjectionFamilyType } from '@/core/projections/types'
import type { ParameterIssue } from '@/core/types/errors'
import type { Translation } from '@/types'
import type { ProjectionId, TerritoryCode } from '@/types/branded'
import type {
  ParameterUpdate,
  ProjectionParameterProvider,
  ProjectionParameters,
} from '@/types/projection-parameters'

import { defineStore } from 'pinia'
import { markRaw, ref } from 'vue'

import { exportableParameters, parameterRegistry } from '@/core/parameters'
import { isPlacedUpright, placeTerritory } from '@/core/positioning'
import { projectionRegistry } from '@/core/projections/registry'
import { ProjectionParameterManager } from '@/services/parameters/projection-parameter-manager'
import { logger } from '@/utils/logger'

const debug = logger.store.parameters

export const useParameterStore = defineStore('parameters', () => {
  const parameterManager = new ProjectionParameterManager()

  const territoryParametersVersion = ref(0)

  function getTerritoryParameters(territoryCode: TerritoryCode): ProjectionParameters {
    void territoryParametersVersion.value
    const params = parameterManager.getTerritoryParameters(territoryCode)

    return params
  }

  function setTerritoryParameter(territoryCode: TerritoryCode, key: keyof ProjectionParameters, value: any) {
    if (value === null || value === undefined) {
      throw new Error(`[ParameterStore] Invalid null/undefined value for ${key} on territory ${territoryCode}. The initializeAtlas action of the composition store should validate before calling.`)
    }

    parameterManager.setTerritoryParameter(territoryCode, key, value)
    territoryParametersVersion.value++
  }

  function setTerritoryParameters(territoryCode: TerritoryCode, parameters: ParameterUpdate) {
    parameterManager.setTerritoryParameters(territoryCode, parameters)
    territoryParametersVersion.value++
  }

  function setTerritoryProjection(territoryCode: TerritoryCode, projectionId: ProjectionId) {
    setTerritoryParameter(territoryCode, 'projectionId', projectionId)
  }

  function changeTerritoryProjection(territoryCode: TerritoryCode, projectionId: ProjectionId) {
    const effective = getEffectiveParameters(territoryCode)
    const unknown = { id: '', family: 'MISCELLANEOUS' } as const
    const previous = projectionRegistry.get(effective.projectionId ?? '') ?? unknown
    const next = projectionRegistry.get(projectionId) ?? unknown
    const changesPlacement = next.family !== previous.family || isPlacedUpright(next) !== isPlacedUpright(previous)
    const hasPositioning = effective.center !== undefined || effective.rotate !== undefined
    // Every d3 projection has clipAngle: a value kept from an azimuthal projection would clip the new one
    const clipAngle = parameterRegistry.getConstraintsForFamily('clipAngle', next.family).relevant ? {} : { clipAngle: undefined }

    setTerritoryParameters(territoryCode, {
      projectionId,
      ...(hasPositioning && changesPlacement ? placeTerritory(effective, next) : {}),
      ...clipAngle,
    })
  }

  function getTerritoryProjection(territoryCode: TerritoryCode): ProjectionId | undefined {
    const effective = getEffectiveParameters(territoryCode)
    return effective.projectionId as ProjectionId | undefined
  }

  function setTerritoryTranslation(territoryCode: TerritoryCode, axis: 'x' | 'y', value: number) {
    const effective = getEffectiveParameters(territoryCode)
    const currentOffset = effective.translateOffset ?? parameterRegistry.getDefaultValue('translateOffset')
    const newOffset: [number, number] = axis === 'x'
      ? [value, currentOffset[1]]
      : [currentOffset[0], value]
    setTerritoryParameter(territoryCode, 'translateOffset', newOffset)
  }

  function getTerritoryTranslation(territoryCode: TerritoryCode): Translation {
    const effective = getEffectiveParameters(territoryCode)
    const offset = effective.translateOffset ?? parameterRegistry.getDefaultValue('translateOffset')
    return { x: offset[0], y: offset[1] }
  }

  function getEffectiveParameters(territoryCode: TerritoryCode): ProjectionParameters {
    void territoryParametersVersion.value
    return parameterManager.getEffectiveParameters(territoryCode)
  }

  // A copy of the parameters of each code that holds some, active or not
  function getAllParameters(): Record<TerritoryCode, ProjectionParameters> {
    return Object.fromEntries(parameterManager.getTerritoryCodes().map(code => [code, getEffectiveParameters(code)]))
  }

  function clearAllTerritoryOverrides(territoryCode: TerritoryCode) {
    parameterManager.clearAllTerritoryOverrides(territoryCode)
    territoryParametersVersion.value++
  }

  function clearAll() {
    parameterManager.clearAll()

    territoryParametersVersion.value++

    debug('All parameters cleared')
  }

  function validateTerritoryParameters(territoryCode: TerritoryCode, family: ProjectionFamilyType): ParameterIssue[] {
    return parameterRegistry.validateParameters(getEffectiveParameters(territoryCode), family)
  }

  function getParameterConstraints(family: ProjectionFamilyType) {
    const relevant = parameterRegistry.getRelevant(family)

    return {
      family,
      constraints: relevant.reduce((acc, def) => {
        const familyConstraints = parameterRegistry.getConstraintsForFamily(def.key as string, family)
        acc[def.key] = {
          parameter: def.key,
          relevant: familyConstraints.relevant,
          required: familyConstraints.required,
          min: familyConstraints.min,
          max: familyConstraints.max,
        }
        return acc
      }, {} as any),
    }
  }

  function getAxisControls(family: ProjectionFamilyType, key: keyof ProjectionParameters): AxisControl[] | undefined {
    return parameterRegistry.getAxisControls(key as string, family)
  }

  function getExportableParameters(territoryCode: string): ProjectionParameters {
    return exportableParameters(getEffectiveParameters(territoryCode as TerritoryCode))
  }

  // markRaw: the composite projections call it at each render, without a reactive proxy
  const parameterProvider: ProjectionParameterProvider = markRaw({
    getEffectiveParameters,
    getExportableParameters,
  })

  return {
    territoryParametersVersion, // Reactive version for watching parameter changes

    getTerritoryParameters,
    setTerritoryParameter,
    setTerritoryParameters,

    setTerritoryProjection,
    changeTerritoryProjection,
    getTerritoryProjection,
    setTerritoryTranslation,
    getTerritoryTranslation,

    getEffectiveParameters,
    getAllParameters,

    clearAllTerritoryOverrides,
    clearAll,

    validateTerritoryParameters,

    getParameterConstraints,
    getAxisControls,

    getExportableParameters,
    parameterProvider,
  }
})
