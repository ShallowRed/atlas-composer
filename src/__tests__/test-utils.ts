import type { AtlasTerritoriesInput, FeaturesInput } from '@atlas-composer/preset-library'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { Topology } from 'topojson-specification'
import type { PresetType } from '#types'
import type { CompositionDemoInput, Place, TerritoryContours } from '@/core/examples'
import type { AtlasId, PresetId, TerritoryCode } from '@/types/branded'
import type { ActiveTerritoryProvider, CompositionEntry, EntryProvider } from '@/types/territory'
import { readdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { buildTerritories, createNaturalEarthSource } from '@atlas-composer/preset-library'
import { mount } from '@vue/test-utils'
import { feature } from 'topojson-client'
import { topology } from 'topojson-server'
import { vi } from 'vitest'
import { defineComponent } from 'vue'
import atlasRegistry from '#configs/atlas-registry.json'
import { getAtlasConfigPath } from '@/core/atlases/registry'
import i18n from '@/i18n'
import { loadAtlasConfiguration } from '@/services/atlas/atlas-config-loader'

export function withSetup<T>(composable: () => T): T {
  let result!: T
  mount(defineComponent({
    setup() {
      result = composable()
      return () => null
    },
  }), { global: { plugins: [i18n] } })
  return result
}

async function serveSiteFile(url: string): Promise<Response> {
  return new Response(await readFile(`.${url}`, 'utf8'))
}

export async function loadAtlasFromConfigs(atlasId: AtlasId) {
  vi.stubGlobal('fetch', serveSiteFile)
  const result = await loadAtlasConfiguration(atlasId)
  if (!result.ok) {
    throw new Error(`${atlasId}: ${result.error.code}`)
  }
}

interface PresetFile {
  id: string
  atlasId: AtlasId
  type: PresetType
  path: string
  json: string
}

// Every file of configs/presets, which scripts/validate-configs.ts keeps declared once in the registry
export function readPresetFiles(): PresetFile[] {
  const registryIds = new Map<string, string>(atlasRegistry.atlases.flatMap(atlas => (atlas.presets ?? [])
    .map(({ id, configPath }) => [`configs/${configPath.replace(/^\.\//, '')}`, id] as const)))

  return readdirSync('configs/presets').flatMap(atlasId => readdirSync(`configs/presets/${atlasId}`).map((file) => {
    const path = `configs/presets/${atlasId}/${file}`
    const json = readFileSync(path, 'utf8')
    return {
      id: registryIds.get(path)!,
      atlasId: atlasId as AtlasId,
      // A composite-custom preset has no type field
      type: (JSON.parse(json).type ?? 'composite-custom') as PresetType,
      path,
      json,
    }
  }))
}

export interface CompositeSource {
  id: string
  atlasId: AtlasId
  presetId?: PresetId
  json: string
  config: CompositeProjectionConfig
}

// Each composite-custom preset, and each fixture: a projection family or a case that the presets leave out, or the rendering parameters
export function readCompositeSources(): CompositeSource[] {
  const presets = readPresetFiles()
    .filter(preset => preset.type === 'composite-custom')
    .map(({ id, atlasId, json }) => ({ id, atlasId, presetId: id as PresetId, json, config: JSON.parse(json) as CompositeProjectionConfig }))

  const families = readdirSync('src/__tests__/fixtures/families').map((file) => {
    const json = readFileSync(`src/__tests__/fixtures/families/${file}`, 'utf8')
    const config = JSON.parse(json) as CompositeProjectionConfig
    return { id: file, atlasId: config.metadata.atlasId as AtlasId, json, config }
  })

  return [...presets, ...families]
}

// A copy of a configuration of France with the French Southern Territories in a frame of zero area, a case that no preset holds
export function withEmptyFrame(config: CompositeProjectionConfig): CompositeProjectionConfig {
  return {
    ...config,
    territories: [...config.territories, {
      code: 'FR-TF',
      name: 'Terres australes et antarctiques françaises',
      projection: { id: 'mercator', family: 'CYLINDRICAL', parameters: { center: [69.348, -49.28], scaleMultiplier: 1 } },
      layout: { translateOffset: [0, 0], pixelClipExtent: [0, 0, 0, 0] },
      bounds: [[39, -50], [77, -37]],
    }],
  }
}

// The configuration of an atlas, as configs/ holds it
export function readAtlasConfig<T>(atlasId: string): T {
  return JSON.parse(readFileSync(`configs/${getAtlasConfigPath(atlasId as AtlasId)!.replace('./', '')}`, 'utf8')) as T
}

const contoursByAtlas = new Map<string, TerritoryContours>()
const countriesByResolution = new Map<string, FeaturesInput>()

function readCountries(resolution: '10m' | '50m'): FeaturesInput {
  if (!countriesByResolution.has(resolution)) {
    const topology = JSON.parse(readFileSync(createRequire(import.meta.url).resolve(`world-atlas/countries-${resolution}.json`), 'utf8')) as Topology
    countriesByResolution.set(resolution, feature(topology, topology.objects.countries!))
  }
  return countriesByResolution.get(resolution)!
}

function readCoastlines(): FeaturesInput {
  return JSON.parse(readFileSync('configs/coastlines.json', 'utf8'))
}

// The contours of an atlas, at 50m by default, built from world-atlas by the function that pnpm geodata:prepare calls at 10m to write src/public/data, which is not versioned
export function readAtlasContours(atlasId: string, resolution: '10m' | '50m' = '50m'): TerritoryContours {
  const key = `${atlasId} ${resolution}`
  if (!contoursByAtlas.has(key)) {
    const atlas = readAtlasConfig<AtlasTerritoriesInput>(atlasId)
    const source = resolution === '50m'
      ? createNaturalEarthSource(readCountries('50m'), '50m', undefined, readCoastlines())
      : createNaturalEarthSource(readCountries('10m'), '10m', readCountries('50m'), readCoastlines())
    contoursByAtlas.set(key, buildTerritories(atlas, source).collection)
  }
  return structuredClone(contoursByAtlas.get(key)!)
}

export const WORLD_TOPOLOGY_FILE = 'world-territories-50m.json'
let worldTopology: string | undefined

// Stubs fetch with the files of the site, as loadAtlasFromConfigs serves them, and with the topology of the world built from readAtlasContours, whose object unMaps lacks Kosovo; answer gives the response for the topology, the topology itself by default
export function stubWorldTopology(answer: (world: string) => Response | Promise<Response> = world => new Response(world)) {
  if (!worldTopology) {
    const territories = readAtlasContours('world')
    // Kosovo is enough to tell the countries of the maps of the United Nations from those of de facto control
    const unMaps = { ...territories, features: territories.features.filter(({ properties }) => properties.code !== 'WD-Kosovo') }
    worldTopology = JSON.stringify(topology({ territories, unMaps }))
  }
  const world = worldTopology
  vi.stubGlobal('fetch', async (url: string) => url.endsWith(WORLD_TOPOLOGY_FILE) ? answer(world) : serveSiteFile(url))
}

// Serves the files of the site to the pages of the atlases, and the outlines of an atlas built from the 50m data
export function stubAtlasPreviewFetch(shouldFail?: (url: string) => boolean) {
  const fetchSpy = vi.fn(async (url: string) => {
    if (shouldFail?.(url)) {
      return new Response('', { status: 500 })
    }
    const match = /\/([a-z-]+)-territories-(?:10m|50m)\.json$/.exec(url)
    if (match) {
      return new Response(JSON.stringify(topology({ territories: readAtlasContours(match[1]!) })))
    }
    return new Response(readFileSync(`.${url}`, 'utf8'))
  })
  vi.stubGlobal('fetch', fetchSpy)
  return fetchSpy
}

// The entry of the composition demo for a preset, as loadCompositionDemo reads it
export function readCompositionDemoInput(presetId: string): CompositionDemoInput {
  const source = readCompositeSources().find(candidate => candidate.presetId === presetId)!
  return {
    config: structuredClone(source.config),
    territories: readAtlasContours(source.atlasId),
    places: JSON.parse(readFileSync('src/public/examples/world-places.json', 'utf8')) as Place[],
  }
}

// The entries of a composite, for a test of a service without the stores
export function entryProviderOf(entries: readonly CompositionEntry[]): EntryProvider {
  return { getEntries: () => entries }
}

// Every entry is active, for a test of a service without the stores
export function allTerritoriesProvider(entries: readonly Pick<CompositionEntry, 'code'>[]): ActiveTerritoryProvider {
  const codes: ReadonlySet<TerritoryCode> = new Set(entries.map(({ code }) => code))
  return { getActiveTerritoryCodes: () => codes }
}

// A composition file of the France atlas with one territory
export const franceCompositionFile: CompositeProjectionConfig = {
  version: '1.1',
  metadata: {
    atlasId: 'france',
    atlasName: 'France',
    exportDate: '2025-10-10T12:00:00.000Z',
    createdWith: 'Atlas composer v1.0',
  },
  referenceScale: 2700,
  canvasDimensions: { width: 960, height: 500 },
  territories: [
    {
      code: 'FR-MET',
      name: 'Metropolitan France',
      projection: {
        id: 'azimuthal-equal-area',
        family: 'AZIMUTHAL',
        parameters: {
          center: [2.5, 47],
          rotate: [-2.5, -47, 0],
          scaleMultiplier: 1.0,
        },
      },
      layout: {
        translateOffset: [0, 0],
      },
      bounds: [
        [-5, 41],
        [10, 51],
      ],
    },
  ],
}
