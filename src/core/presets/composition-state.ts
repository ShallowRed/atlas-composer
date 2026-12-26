import type { CanvasDimensions, CompositeProjectionConfig, EditorState, TerritoryConfig as FileTerritory } from '@atlas-composer/specification'
import type { I18nValue } from '#types'
import type { BorderRule } from '@/core/atlases/border-rule'
import type { CompositionProposal } from '@/core/territories/proposal'
import type { PresetId, TerritoryCode } from '@/types/branded'
import type { ProjectionParameters } from '@/types/projection-parameters'
import type { CompositionEntry, TerritoryConfig } from '@/types/territory'

import { DEFAULT_REFERENCE_SCALE } from '@atlas-composer/specification'
import { findPresetById } from '@/core/atlases/registry'
import { isFreeWorld } from '@/core/atlases/utils'
import { DEFAULT_CANVAS_DIMENSIONS } from '@/core/projections/defaults'
import { isZoneCode, zoneBox, zonePrecedes } from '@/core/zones'
import { extractTerritoryParameters } from './converter'

interface Canvas { referenceScale: number, dimensions: CanvasDimensions }

// The parameters of each entry, active or unchecked, and the codes of the active ones. For a file, the state that the editor's
// Reset all returns to is the reference that the file carries when the editor resumes it, and its active territories and its
// canvas otherwise. The proposal, the zones that come from a preset's layout and the preset come from a file only when the editor resumes it
export interface CompositionState {
  territoryParameters: Record<TerritoryCode, ProjectionParameters>
  activeTerritories: TerritoryCode[]
  entries: CompositionEntry[]
  canvas: Canvas | null
  // The state that the editor's Reset all returns to; without it, the parameters and the canvas of the state
  reference?: { territoryParameters: Record<TerritoryCode, ProjectionParameters>, canvas: Canvas }
  proposal?: CompositionProposal
  layoutZones?: TerritoryCode[]
  presetId?: PresetId
  // The rule of the borders of the free world; without it, de facto control
  borders?: BorderRule
}

interface ReadOptions {
  // The reading of a saved composition or of a link, which takes the reference, the proposal, the zones of a layout and the preset of the file
  resume?: boolean
  // The codes of the atlas, in the order where the unchecked entries take their place
  catalogueCodes?: readonly string[]
}

// A territory without bounds in the file gets no bounds, as in the loader, which routes no point to it
function entriesOf(territories: readonly FileTerritory[], traced: EditorState['tracedMainMap']): CompositionEntry[] {
  return territories.map(({ code, name, bounds }) => ({
    code: code as TerritoryCode,
    name,
    ...(bounds && { bounds }),
    ...(traced?.code === code && { traced: traced.bounds }),
  }))
}

function canvasOf({ referenceScale, canvasDimensions }: { referenceScale: number, canvasDimensions: CanvasDimensions }): Canvas {
  return { referenceScale, dimensions: canvasDimensions }
}

// The commands of the editor compose the territories of a proposal again: each one is an entry, once, that the atlas or a traced box places
function isComposable({ codes, additions }: CompositionProposal, entries: readonly CompositionEntry[], catalogueCodes: readonly string[]): boolean {
  const proposed = [...codes, ...additions]
  return codes.length > 0 && new Set(proposed).size === proposed.length && proposed.every((code) => {
    const entry = entries.find(candidate => candidate.code === code)
    return entry !== undefined && (isZoneCode(code) ? zoneBox(entry) !== undefined : catalogueCodes.includes(code))
  })
}

// The state that Reset all returns to, without the codes that are no entry of the file; none when no code is left.
// An active code that neither the reference nor the atlas places returns to the parameters of the file
function referenceOf(reference: NonNullable<EditorState['reference']>, { territories: active }: CompositeProjectionConfig, entryCodes: ReadonlySet<string>, catalogueCodes: readonly string[]): CompositionState['reference'] {
  const territories = reference.territories.filter(({ code }) => entryCodes.has(code))
  if (territories.length === 0 && reference.territories.length > 0) {
    return undefined
  }
  const referenceCodes = new Set(territories.map(({ code }) => code))
  const unplaced = active.filter(({ code }) => !referenceCodes.has(code) && !catalogueCodes.includes(code))
  return { territoryParameters: extractTerritoryParameters({ territories: [...territories, ...unplaced] }), canvas: canvasOf(reference) }
}

// The editor state of a file: its unchecked territories take their place among the territories in the order of the catalogue.
// readCompositeConfig has replaced an unknown arrangement or scale mode of the proposal and dropped an unknown reason
export function compositionStateFromConfig(config: CompositeProjectionConfig, { resume = false, catalogueCodes = [] }: ReadOptions = {}): CompositionState {
  const { editor } = config
  const unchecked = editor?.uncheckedTerritories ?? []
  const entries = entriesOf(unchecked, editor?.tracedMainMap)
    .reduce((placed, entry) => insertInCatalogueOrder(placed, entry, catalogueCodes), entriesOf(config.territories, editor?.tracedMainMap))
  const canvas = canvasOf(config)
  const activeParameters = extractTerritoryParameters(config)
  const entryCodes = new Set<string>(entries.map(({ code }) => code))
  const reference = (resume && editor?.reference && referenceOf(editor.reference, config, entryCodes, catalogueCodes)) || { territoryParameters: activeParameters, canvas }
  const layoutZones = resume ? editor?.layoutZones?.filter(code => isZoneCode(code) && entryCodes.has(code)) as TerritoryCode[] | undefined : undefined
  const savedProposal = resume ? editor?.proposal as CompositionProposal | undefined : undefined
  const proposal = savedProposal && isComposable(savedProposal, entries, catalogueCodes) ? savedProposal : undefined
  const preset = resume && editor?.presetId !== undefined ? findPresetById(editor.presetId as PresetId) : undefined

  return {
    territoryParameters: { ...extractTerritoryParameters({ territories: unchecked }), ...activeParameters },
    activeTerritories: config.territories.map(territory => territory.code as TerritoryCode),
    entries,
    canvas,
    reference,
    ...(proposal && { proposal }),
    ...(layoutZones && { layoutZones }),
    ...(preset?.atlasId === config.metadata.atlasId && { presetId: preset.preset.id as PresetId }),
    ...(isFreeWorld(config.metadata.atlasId) && editor?.borders && { borders: editor.borders }),
  }
}

// The file of the export dialog, without the reference, the zones of a layout and the preset, which the saved composition and the links keep
export function exportedFile(config: CompositeProjectionConfig): CompositeProjectionConfig {
  const { editor, ...file } = config
  if (!editor) {
    return config
  }
  const { reference: _reference, layoutZones: _layoutZones, presetId: _presetId, ...kept } = editor
  return Object.keys(kept).length > 0 ? { ...file, editor: kept } : file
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

// The same composition on a canvas wider on the right. The offset of a frame starts from the center of the canvas, so each one,
// active, unchecked or of the reference, moves by half of the added width to keep its place
export function widenCanvas(state: CompositionState & { canvas: Canvas }, addedWidth: number): CompositionState {
  const widened = ({ referenceScale, dimensions }: Canvas): Canvas => ({ referenceScale, dimensions: { ...dimensions, width: dimensions.width + addedWidth } })
  const shifted = (parameters: CompositionState['territoryParameters']): CompositionState['territoryParameters'] =>
    Object.fromEntries(Object.entries(parameters).map(([code, { translateOffset: [x, y] = [0, 0], ...kept }]) => [code, { ...kept, translateOffset: [x - addedWidth / 2, y] }]))
  return {
    ...state,
    territoryParameters: shifted(state.territoryParameters),
    canvas: widened(state.canvas),
    ...(state.reference && { reference: { territoryParameters: shifted(state.reference.territoryParameters), canvas: widened(state.reference.canvas) } }),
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
