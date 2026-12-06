import type { CanvasDimensions, CompositeProjectionConfig } from '@atlas-composer/specification'
import type { I18nValue } from '#types'
import type { TerritoryCode } from '@/types/branded'
import type { ProjectionParameters } from '@/types/projection-parameters'
import type { CompositionEntry, TerritoryConfig } from '@/types/territory'

import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { DEFAULT_CANVAS_DIMENSIONS, FALLBACK_PROJECTION_ID } from '@/core/projections/defaults'
import { referenceParameters } from '@/core/territories/territory-reset-service'
import { isZoneCode, zonePrecedes } from '@/core/zones'
import { extractTerritoryParameters } from './converter'

export interface CompositionState {
  territoryParameters: Record<TerritoryCode, ProjectionParameters>
  activeTerritories: TerritoryCode[]
  entries: CompositionEntry[]
  canvas: { referenceScale: number, dimensions: CanvasDimensions } | null
}

// A territory without bounds in the file gets no bounds, as in the loader, which routes no point to it
function entriesOf(config: CompositeProjectionConfig): CompositionEntry[] {
  return config.territories.map(({ code, name, bounds }) => ({ code: code as TerritoryCode, name, ...(bounds && { bounds }) }))
}

export function compositionStateFromConfig(config: CompositeProjectionConfig): CompositionState {
  return {
    territoryParameters: extractTerritoryParameters(config),
    activeTerritories: config.territories.map(territory => territory.code as TerritoryCode),
    entries: entriesOf(config),
    canvas: { referenceScale: config.referenceScale, dimensions: config.canvasDimensions },
  }
}

// The state of a view whose preset is of another type than a composite file
export function compositionStateWithoutConfig(territoryCodes: TerritoryCode[]): CompositionState {
  return {
    territoryParameters: Object.fromEntries(territoryCodes.map(code => [code, referenceParameters({ projectionId: FALLBACK_PROJECTION_ID })])),
    activeTerritories: [],
    entries: [],
    canvas: null,
  }
}

// The state of an empty free world: no entry, no active code, the default canvas
export function emptyCompositionState(): CompositionState {
  return {
    territoryParameters: {},
    activeTerritories: [],
    entries: [],
    canvas: { referenceScale: DEFAULT_REFERENCE_SCALE, dimensions: { ...DEFAULT_CANVAS_DIMENSIONS } },
  }
}

// The translated name of the catalogue for a code that it declares, else the fallback name
export function entryName(code: string, fallback: I18nValue, catalogue: readonly Pick<TerritoryConfig, 'code' | 'name'>[]): I18nValue {
  return catalogue.find(territory => territory.code === code)?.name ?? fallback
}

// The entries with an entry inserted before the first entry that follows it in the order of the catalogue,
// at the end for a code that the catalogue does not declare; a zone goes before the first zone at the head that it precedes, else after these zones, and before any other entry,
// so that the first box that holds a point, which receives it, is the box of a zone traced over a territory
export function insertInCatalogueOrder(entries: readonly CompositionEntry[], entry: CompositionEntry, catalogueCodes: readonly string[]): CompositionEntry[] {
  if (isZoneCode(entry.code)) {
    const head = entries.findIndex(other => !isZoneCode(other.code) || zonePrecedes(entry, other))
    return head === -1 ? [...entries, entry] : [...entries.slice(0, head), entry, ...entries.slice(head)]
  }
  const rank = catalogueCodes.indexOf(entry.code)
  const next = rank === -1 ? -1 : entries.findIndex(({ code }) => catalogueCodes.indexOf(code) > rank)
  return next === -1 ? [...entries, entry] : [...entries.slice(0, next), entry, ...entries.slice(next)]
}
