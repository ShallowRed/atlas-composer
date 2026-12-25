import type { CanvasDimensions } from '@atlas-composer/specification'
import type { Arrangement, ScaleMode } from '@/core/territories/proposal'
import type { AtlasId, PresetId } from '@/types/branded'
import { findPresetById, getAtlasConfigPath } from '@/core/atlases/registry'
import { CANVAS_LENGTH_CONTROL } from '@/core/parameters/composition-controls'
import { knownProposalOptions } from '@/core/territories/proposal'

interface SharedLinkTerritory {
  scale?: number
  translation?: [number, number]
}

// The version of the placement of a proposal. The scales of the territories of a link depend on it: a link without version comes from
// the proposals that tilted the globe under their conics, a link of version 2 from those that kept the central meridian of a transverse mercator at 0°
const PROPOSAL_VERSION = '3'

// A proposal in a link: its composed territories, those added after it in their order, its options and its canvas
export interface SharedLinkProposal {
  codes: string[]
  added: string[]
  arrangement: Arrangement
  scaleMode: ScaleMode
  canvas?: CanvasDimensions
}

export interface SharedLink {
  atlas?: AtlasId
  preset?: PresetId
  territories: Map<string, SharedLinkTerritory>
  proposal?: SharedLinkProposal
  // The whole composition, as packComposition wrote it: the settings of the query, which earlier links hold, are then left out
  packedComposition?: string
}

const COMPOSITION_FRAGMENT = '#composition='

function readTerritorySettings(value: unknown): Map<string, number> {
  const settings = new Map<string, number>()
  if (typeof value !== 'string') {
    return settings
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  }
  catch {
    return settings
  }

  if (typeof parsed === 'object' && parsed !== null) {
    for (const [key, number] of Object.entries(parsed)) {
      if (typeof number === 'number' && Number.isFinite(number)) {
        settings.set(key, number)
      }
    }
  }
  return settings
}

function readTerritories(value: unknown): Map<string, SharedLinkTerritory> {
  const settings = readTerritorySettings(value)
  const territories = new Map<string, SharedLinkTerritory>()
  const territoryOf = (code: string) => territories.get(code) ?? territories.set(code, {}).get(code)!

  for (const [key, number] of settings) {
    if (key.startsWith('s_')) {
      territoryOf(key.slice(2)).scale = number
    }
    else if (key.startsWith('tx_')) {
      const code = key.slice(3)
      const y = settings.get(`ty_${code}`)
      if (y !== undefined) {
        territoryOf(code).translation = [number, y]
      }
    }
  }
  return territories
}

function readCodes(value: unknown): string[] {
  return typeof value === 'string' ? value.split(',').filter(code => code !== '') : []
}

function readCanvas(value: unknown): CanvasDimensions | undefined {
  const match = typeof value === 'string' ? /^(\d+)x(\d+)$/.exec(value) : null
  const [width, height] = match ? [Number(match[1]), Number(match[2])] : []
  const { min, max } = CANVAS_LENGTH_CONTROL.domain
  const inBounds = (length: number | undefined) => length !== undefined && length >= min && length <= max
  return inBounds(width) && inBounds(height) ? { width: width!, height: height! } : undefined
}

// An unknown arrangement or scale takes the starting option; a code added twice, or already composed, counts once
function readProposal(query: Record<string, unknown>): SharedLinkProposal | undefined {
  const codes = [...new Set(readCodes(query.proposal))]
  if (codes.length === 0) {
    return undefined
  }
  const added = [...new Set(readCodes(query.added))].filter(code => !codes.includes(code))
  const canvas = readCanvas(query.canvas)
  return { codes, added, ...knownProposalOptions(query.arrangement, query.scaleMode), ...(canvas ? { canvas } : {}) }
}

export function parseSharedLink(query: Record<string, unknown>, fragment = ''): SharedLink {
  const { atlas } = query
  const link: SharedLink = { territories: new Map() }

  if (typeof atlas === 'string' && getAtlasConfigPath(atlas as AtlasId)) {
    link.atlas = atlas as AtlasId
  }
  if (fragment.startsWith(COMPOSITION_FRAGMENT)) {
    link.packedComposition = fragment.slice(COMPOSITION_FRAGMENT.length)
    return link
  }

  link.territories = readTerritories(query.t)
  const proposal = readProposal(query)
  if (proposal) {
    link.proposal = proposal
    if (query.proposalVersion !== PROPOSAL_VERSION) {
      link.territories = new Map()
    }
  }
  else if (typeof query.preset === 'string') {
    const found = findPresetById(query.preset as PresetId)
    if (found) {
      if (atlas === undefined) {
        link.atlas = found.atlasId
        link.preset = found.preset.id as PresetId
      }
      else if (link.atlas === found.atlasId) {
        link.preset = found.preset.id as PresetId
      }
    }
  }

  return link
}

// The end of the address of a shared link, which parseSharedLink reads back. The browser does not send the fragment to the server of the site,
// which refuses a long address
export function sharedLinkAddress(atlasId: string, packedComposition: string): string {
  return `?atlas=${atlasId}${COMPOSITION_FRAGMENT}${packedComposition}`
}
