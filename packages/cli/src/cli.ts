#!/usr/bin/env node
import type { AtlasTerritoriesInput, TerritorySource } from '@atlas-composer/preset-library'
import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { CoordinateSpace } from './frames.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { buildTerritories, catalog, getPreset, getPresetMetadata } from '@atlas-composer/preset-library'
import { ConfigValidationError, ProjectionLoader, validateConfig } from '@atlas-composer/projection-loader'
import { registerAllD3Projections } from '@atlas-composer/projection-loader/helpers'
import { describeComposite } from '@atlas-composer/projection-loader/neutral'
import { toRfc7946 } from './antimeridian.js'
import { composeTerritories } from './compose.js'
import { entrySelector } from './entries.js'
import { naturalEarthSource } from './natural-earth.js'
import { projectFeatures } from './project.js'

const USAGE = `Usage:
  atlas-composer territories <atlas> [--resolution 10m|50m|110m] [--data <file>]
  atlas-composer compose <preset|file.json> [--resolution 10m|50m|110m] [--data <file>] [--coordinates canvas|main-frame] --out <file>
  atlas-composer project <preset|file.json> --data <file> [--coordinates canvas|main-frame] --out <file>
  atlas-composer describe <preset|file.json>

Commands:
  territories  Writes the territories of an atlas to the standard output, as GeoJSON
  compose      Writes the territories placed in a composite projection to --out, as GeoJSON,
               and the composition metadata with omitted territories to <out>.json
  project      Projects arbitrary GeoJSON features (points, lines, polygons) into the composite
               coordinate space and writes them to --out, with metadata in <out>.json
  describe     Writes the PROJ pipeline and the frame of each territory of a composite
               projection to the standard output, as JSON

Options:
  --resolution <value>   Natural Earth resolution, for territories and compose: 10m, 50m or 110m
                         [default: 50m]
  --data <file>          GeoJSON input file: territory polygons keyed by properties.code for
                         territories and compose, or any FeatureCollection for project
  --coordinates <value>  Output coordinate space, for compose and project: canvas or main-frame
                         [default: canvas]
  --out <file>           Output GeoJSON file path, for compose and project
  --help                 Shows this message`

const DEFAULT_RESOLUTION = '50m'
const DEFAULT_COORDINATES: CoordinateSpace = 'canvas'

const require = createRequire(import.meta.url)

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readAtlas(atlasId: string): AtlasTerritoriesInput {
  if (!Object.hasOwn(catalog.atlases, atlasId)) {
    throw new Error(`Unknown atlas "${atlasId}". Atlases: ${Object.keys(catalog.atlases).join(', ')}`)
  }
  return require(`@atlas-composer/preset-library/atlases/${atlasId}`)
}

function readSource(data: string | undefined, resolution: string): TerritorySource {
  return data ? { kind: 'by-code', features: readJson(data) } : naturalEarthSource(resolution)
}

function parseCoordinateSpace(value: string | undefined): CoordinateSpace {
  if (value === undefined) {
    return DEFAULT_COORDINATES
  }
  if (value === 'canvas' || value === 'main-frame') {
    return value
  }
  throw new Error(`Unknown coordinate space "${value}". Expected canvas or main-frame`)
}

function createLoader(): ProjectionLoader {
  const loader = new ProjectionLoader()
  registerAllD3Projections(factories => loader.registerAll(factories))
  return loader
}

async function readComposite(target: string): Promise<CompositeProjectionConfig> {
  if (target.endsWith('.json')) {
    const config = readJson(target)
    const { valid, errors } = validateConfig(config)
    if (!valid) {
      throw new ConfigValidationError(errors)
    }
    return config
  }
  const metadata = getPresetMetadata(target)
  if (!metadata) {
    throw new Error(`Unknown preset "${target}"`)
  }
  const config = await getPreset(target)
  if (!config) {
    throw new Error(`The preset "${target}" has no file`)
  }
  return config
}

function reportEmptyTerritories(codes: string[], resolution: string) {
  if (codes.length > 0) {
    console.error(`Left out, without polygon at ${resolution}, drawn at 10m: ${codes.join(', ')}`)
  }
}

function territories(atlasId: string, options: { data?: string, out?: string, coordinates?: string, resolution: string }) {
  if (options.out) {
    throw new Error('territories writes to the standard output: redirect it to a file in place of --out')
  }
  if (options.coordinates) {
    throw new Error('territories writes longitudes and latitudes: remove --coordinates')
  }
  const { collection, skippedFeatures, emptyTerritories } = buildTerritories(readAtlas(atlasId), readSource(options.data, options.resolution))
  if (skippedFeatures.length > 0) {
    console.error(`Left out, without geometry or name: ${skippedFeatures.join(', ')}`)
  }
  reportEmptyTerritories(emptyTerritories, options.resolution)
  process.stdout.write(`${JSON.stringify(toRfc7946(collection))}\n`)
}

async function compose(target: string, options: { data?: string, out?: string, coordinates?: string, resolution: string }) {
  if (!options.out) {
    throw new Error('compose writes a file: give its path with --out')
  }
  const coordinateSpace = parseCoordinateSpace(options.coordinates)
  const config = await readComposite(target)
  if (config.editor?.borders) {
    console.error('Countries drawn by de facto control: compose does not read editor.borders')
  }
  const { collection: built, emptyTerritories } = buildTerritories(readAtlas(config.metadata.atlasId), readSource(options.data, options.resolution))
  const entriesPlacing = entrySelector(config, config.territories)
  reportEmptyTerritories(emptyTerritories.filter(code => entriesPlacing(code).length > 0), options.resolution)

  const { collection, ...composition } = composeTerritories(createLoader(), config, built, { coordinateSpace })

  writeFileSync(options.out, `${JSON.stringify(collection)}\n`)
  writeFileSync(`${options.out}.json`, `${JSON.stringify(composition, null, 2)}\n`)
}

async function project(target: string, options: { data?: string, out?: string, coordinates?: string }) {
  if (!options.data) {
    throw new Error('project reads GeoJSON features: give their path with --data')
  }
  if (!options.out) {
    throw new Error('project writes a file: give its path with --out')
  }
  const coordinateSpace = parseCoordinateSpace(options.coordinates)
  const config = await readComposite(target)
  const data = readJson(options.data)

  const { collection, ...metadata } = projectFeatures(createLoader(), config, data, { coordinateSpace })

  writeFileSync(options.out, `${JSON.stringify(collection)}\n`)
  writeFileSync(`${options.out}.json`, `${JSON.stringify(metadata, null, 2)}\n`)
}

async function describe(target: string, options: { data?: string, out?: string, coordinates?: string }) {
  if (options.data) {
    throw new Error('describe reads no geometry: remove --data')
  }
  if (options.out) {
    throw new Error('describe writes to the standard output: redirect it to a file in place of --out')
  }
  if (options.coordinates) {
    throw new Error('describe writes PROJ pipelines: remove --coordinates')
  }
  const description = describeComposite(await readComposite(target))
  process.stdout.write(`${JSON.stringify(description, null, 2)}\n`)
}

async function main() {
  const { values, positionals: [command, target] } = parseArgs({
    allowPositionals: true,
    options: {
      resolution: { type: 'string', default: DEFAULT_RESOLUTION },
      data: { type: 'string' },
      coordinates: { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  })

  if (values.help) {
    console.log(USAGE)
    return
  }
  if (command === 'territories' && target) {
    territories(target, values)
    return
  }
  if (command === 'compose' && target) {
    await compose(target, values)
    return
  }
  if (command === 'project' && target) {
    await project(target, values)
    return
  }
  if (command === 'describe' && target) {
    await describe(target, values)
    return
  }
  throw new Error(USAGE)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
