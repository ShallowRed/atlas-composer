import type { BackendConfig } from '#types'
import type { MultiPolygonGeometry } from '../packages/preset-library/src/rewind.js'
import { readdir, readFile } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'
import process from 'node:process'
import { validateConfig } from '@atlas-composer/specification'
import { listConfigs, listPresetFiles, loadConfig, loadRegistry } from '#scripts/config/loader'
import { listExplanationErrors } from '#scripts/utils/explanations'
import { logger } from '#scripts/utils/logger'
import { validateCoastlinesSchema, validateRegistrySchema, validateUnBordersSchema } from '#scripts/utils/schema-validator'
import { listCoastGeometryErrors } from '../packages/preset-library/src/geometry-validity.js'

interface ValidationResults {
  errors: string[]
  warnings: string[]
  info: string[]
}

interface ValidationSummary extends ValidationResults {
  atlas: string
  success: boolean
  hasWarnings: boolean
}

interface GeoJSONFeature {
  type: 'Feature'
  id: string
  properties: {
    code?: string
    [key: string]: any
  }
  geometry: any
}

interface GeoJSONFeatureCollection {
  type: 'FeatureCollection'
  features: GeoJSONFeature[]
}

interface TopoJSONData {
  type: string
  objects?: {
    territories?: {
      geometries?: Array<{ properties?: { code?: string } }>
    }
    unMaps?: object
  }
}

interface CoastlinesFile {
  features: Array<{ properties: { code: string }, geometry: MultiPolygonGeometry }>
}

type GeneratedData = GeoJSONFeatureCollection | TopoJSONData

// The atlas of the free world opens on an empty composition, without preset. FREE_WORLD_ATLAS_ID of src/core/atlases/utils.ts holds the same id; a script cannot import that module, which imports through the alias @/
const FREE_WORLD_ATLAS = 'world'

async function loadBackendConfig(atlas: string): Promise<BackendConfig | null> {
  try {
    const { backend } = await loadConfig(atlas)
    return backend
  }
  catch {
    return null
  }
}

async function loadGeneratedData(atlas: string, resolution: string): Promise<GeneratedData | null> {
  try {
    const dataPath = resolve(process.cwd(), `src/public/data/${atlas}-territories-${resolution}.json`)
    const content = await readFile(dataPath, 'utf-8')
    return JSON.parse(content) as GeneratedData
  }
  catch {
    return null
  }
}
async function findAvailableResolutions(atlas: string): Promise<string[]> {
  const resolutions = ['10m', '50m', '110m']
  const available: string[] = []

  for (const resolution of resolutions) {
    const data = await loadGeneratedData(atlas, resolution)
    if (data) {
      available.push(resolution)
    }
  }

  return available
}

function extractBackendCodes(config: BackendConfig): string[] {
  return Object.values(config.territories).map(t => t.code)
}

function extractDataCodes(data: GeneratedData): string[] {
  if ('features' in data && data.type === 'FeatureCollection') {
    return data.features
      .map(f => f.properties?.code)
      .filter((code): code is string => typeof code === 'string')
  }
  else if (data.objects?.territories?.geometries) {
    return data.objects.territories.geometries.map(g => g.properties?.code).filter((code): code is string => typeof code === 'string')
  }
  return []
}

async function validatePresetFiles(atlas: string): Promise<string[]> {
  const errors: string[] = []
  const presets = await listPresetFiles(atlas)

  const defaults = presets.filter(preset => preset.isDefault).map(preset => preset.id)
  if (atlas === FREE_WORLD_ATLAS) {
    if (presets.length > 0) {
      errors.push(`The atlas of the free world has ${presets.length} presets, expected none`)
    }
  }
  else if (defaults.length !== 1) {
    errors.push(`Atlas has ${defaults.length} default presets, expected 1${defaults.length > 0 ? `: ${defaults.join(', ')}` : ''}`)
  }

  for (const preset of presets) {
    const file = relative(process.cwd(), preset.path)
    if (!preset.id.startsWith(`${atlas}-`)) {
      errors.push(`Preset ${preset.id} does not start with ${atlas}-`)
    }
    const expectedPath = `./presets/${atlas}/${preset.id}.json`
    if (preset.configPath !== expectedPath) {
      errors.push(`Preset ${preset.id} has configPath ${preset.configPath}, expected ${expectedPath}`)
    }

    let content: string
    try {
      content = await readFile(preset.path, 'utf-8')
    }
    catch {
      errors.push(`Preset file not found: ${preset.id}: ${file}`)
      continue
    }

    let json: unknown
    try {
      json = JSON.parse(content)
    }
    catch (error) {
      errors.push(`Preset ${file} is not valid JSON: ${(error as Error).message}`)
      continue
    }
    const result = validateConfig(json)
    if (!result.valid) {
      const details = result.errors.map(error => `${error.path}: ${error.message}`).join('; ')
      errors.push(`Preset ${file} does not follow the specification: ${details}`)
    }
  }

  return errors
}

async function validatePresetDeclarations(atlases: string[]): Promise<string[]> {
  const declarations = new Map<string, string[]>()
  const owners = new Map<string, string[]>()
  for (const atlas of atlases) {
    for (const preset of await listPresetFiles(atlas)) {
      const file = relative(process.cwd(), preset.path)
      declarations.set(file, [...declarations.get(file) ?? [], preset.id])
      for (const id of [preset.id, ...preset.formerIds]) {
        owners.set(id, [...owners.get(id) ?? [], preset.id])
      }
    }
  }

  const errors = [...owners]
    .filter(([, presets]) => presets.length > 1)
    .map(([id, presets]) => `Identifier ${id} opens several presets, current or former: ${presets.join(', ')}`)
  const presetsDir = resolve(process.cwd(), 'configs/presets')
  for (const entry of await readdir(presetsDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) {
      continue
    }
    const file = relative(process.cwd(), join(entry.parentPath, entry.name))
    const ids = declarations.get(file) ?? []
    if (ids.length === 0) {
      errors.push(`Preset file not declared in configs/atlas-registry.json: ${file}`)
    }
    else if (ids.length > 1) {
      errors.push(`Preset file declared by several presets: ${file}: ${ids.join(', ')}`)
    }
  }
  return errors
}

async function validateCoastlines(atlases: string[]): Promise<string[]> {
  const coastlines = JSON.parse(await readFile(resolve(process.cwd(), 'configs/coastlines.json'), 'utf-8'))
  const schemaErrors = await validateCoastlinesSchema(coastlines)
  if (schemaErrors.length > 0) {
    return schemaErrors
  }
  const configs = await Promise.all(atlases.map(loadBackendConfig))
  const codes = new Set(configs.flatMap(config => config ? extractBackendCodes(config) : []))
  const { features } = coastlines as CoastlinesFile
  const unknownTerritories = features.filter(({ properties }) => !codes.has(properties.code)).map(({ properties }) => `No atlas has the territory ${properties.code}`)
  const geometryErrors = features.flatMap(({ properties, geometry }) => listCoastGeometryErrors(properties.code, geometry))
  return [...unknownTerritories, ...geometryErrors]
}

async function validateUnBorders(): Promise<string[]> {
  return validateUnBordersSchema(JSON.parse(await readFile(resolve(process.cwd(), 'configs/un-borders.json'), 'utf-8')))
}

async function validateExplanations(): Promise<string[]> {
  const directory = resolve(process.cwd(), 'configs/explanations')
  const errors = await Promise.all((await readdir(directory)).map(async (name) => {
    const config = await loadBackendConfig(basename(name, '.json'))
    return config
      ? listExplanationErrors(JSON.parse(await readFile(resolve(directory, name), 'utf-8')), extractBackendCodes(config))
          .then(messages => messages.map(message => `${name}: ${message}`))
      : [`${name}: no atlas has this name`]
  }))
  return errors.flat()
}

async function validateAtlas(atlas: string): Promise<ValidationSummary> {
  logger.section(`Validating: ${atlas}`)

  const results: ValidationResults = {
    errors: [],
    warnings: [],
    info: [],
  }

  const backendConfig = await loadBackendConfig(atlas)
  if (!backendConfig) {
    results.errors.push(`Atlas config not found in registry`)
  }
  else {
    const territoryCount = Object.keys(backendConfig.territories).length
    const isWildcard = territoryCount === 0
    if (isWildcard) {
      results.info.push(`Atlas config found: wildcard atlas (territories loaded dynamically)`)
    }
    else {
      results.info.push(`Atlas config found: ${territoryCount} territory definitions`)
    }
  }

  results.errors.push(...await validatePresetFiles(atlas))

  const availableResolutions = await findAvailableResolutions(atlas)
  if (availableResolutions.length === 0) {
    results.warnings.push(`No generated data found for any resolution (run: pnpm geodata:prepare ${atlas})`)
  }
  else {
    results.info.push(`Available resolutions: ${availableResolutions.join(', ')}`)

    for (const resolution of availableResolutions) {
      const generatedData = await loadGeneratedData(atlas, resolution)
      if (generatedData) {
        const dataFormat = generatedData.type
        let featureCount = 0
        if (dataFormat === 'FeatureCollection' && 'features' in generatedData) {
          featureCount = generatedData.features.length
        }
        else if ('objects' in generatedData && generatedData.objects?.territories?.geometries) {
          featureCount = generatedData.objects.territories.geometries.length
        }
        results.info.push(`  ${resolution}: ${dataFormat} with ${featureCount} features`)

        // The free world reads its countries at 50m, by de facto control and by the maps of the United Nations
        if (atlas === FREE_WORLD_ATLAS && resolution === '50m' && !('objects' in generatedData && generatedData.objects?.unMaps)) {
          results.errors.push(`  ${resolution}: No countries of the maps of the United Nations (run: pnpm geodata:prepare ${atlas})`)
        }

        if (backendConfig && Object.keys(backendConfig.territories).length > 0) {
          const backendCodes = extractBackendCodes(backendConfig)
          const dataCodes = extractDataCodes(generatedData)

          const missingInData = backendCodes.filter(code => !dataCodes.includes(code))
          if (missingInData.length > 0) {
            results.errors.push(`  ${resolution}: Territories in atlas config but not in data: ${missingInData.join(', ')}`)
          }

          const orphanedInData = dataCodes.filter(code => !backendCodes.includes(code))
          if (orphanedInData.length > 0) {
            results.warnings.push(`  ${resolution}: Territories in data but not in atlas config: ${orphanedInData.join(', ')}`)
          }

          if (missingInData.length === 0 && orphanedInData.length === 0) {
            results.info.push(`  ${resolution}: ✓ Atlas config and data are in sync (${backendCodes.length} territories)`)
          }
        }
        else if (backendConfig) {
          const dataCodes = extractDataCodes(generatedData)
          results.info.push(`  ${resolution}: ✓ Wildcard atlas with ${dataCodes.length} territories loaded`)
        }
      }
    }
  }

  results.info.forEach((msg) => {
    logger.success(msg)
  })

  results.warnings.forEach((msg) => {
    logger.warning(msg)
  })

  results.errors.forEach((msg) => {
    logger.error(msg)
  })

  logger.newline()

  return {
    atlas,
    success: results.errors.length === 0,
    hasWarnings: results.warnings.length > 0,
    ...results,
  }
}

async function listAvailableAtlases(): Promise<string[]> {
  return await listConfigs()
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)

  if (args.length === 0 || args[0] === '--help') {
    logger.log('Usage: pnpm geodata:validate <atlas|--all>')
    logger.log('\nExamples:')
    logger.log('  pnpm geodata:validate portugal')
    logger.log('  pnpm geodata:validate france')
    logger.log('  pnpm geodata:validate --all')
    return
  }

  if (args[0] === '--all') {
    const atlases = await listAvailableAtlases()
    logger.section(`Validating all atlases (${atlases.length})`)
    logger.newline()

    const results: ValidationSummary[] = []
    for (const atlas of atlases) {
      const result = await validateAtlas(atlas)
      results.push(result)
    }

    logger.section('Validating: configs/atlas-registry.json')
    const registryErrors = await validateRegistrySchema(await loadRegistry())
    registryErrors.forEach((msg) => {
      logger.error(msg)
    })
    if (registryErrors.length === 0) {
      logger.success('The registry matches configs/schemas/atlas-registry.schema.json')
    }
    logger.newline()

    logger.section('Validating: configs/presets')
    const declarationErrors = await validatePresetDeclarations(atlases)
    declarationErrors.forEach((msg) => {
      logger.error(msg)
    })
    if (declarationErrors.length === 0) {
      logger.success('Each preset file is declared once in the registry, and each identifier opens one preset')
    }
    logger.newline()

    logger.section('Validating: configs/coastlines.json')
    const coastlineErrors = await validateCoastlines(atlases)
    coastlineErrors.forEach((msg) => {
      logger.error(msg)
    })
    if (coastlineErrors.length === 0) {
      logger.success('The coasts match configs/schemas/coastlines.schema.json, have valid geometries, and each has the code of a territory')
    }
    logger.newline()

    logger.section('Validating: configs/un-borders.json')
    const unBorderErrors = await validateUnBorders()
    unBorderErrors.forEach((msg) => {
      logger.error(msg)
    })
    if (unBorderErrors.length === 0) {
      logger.success('The lines match configs/schemas/un-borders.schema.json')
    }
    logger.newline()

    logger.section('Validating: configs/explanations')
    const explanationErrors = await validateExplanations()
    explanationErrors.forEach((msg) => {
      logger.error(msg)
    })
    if (explanationErrors.length === 0) {
      logger.success('The explanations match configs/schemas/explanations.schema.json, and each has territories of its atlas and a source')
    }
    logger.newline()

    logger.section('Summary')
    const successful = results.filter(r => r.success)
    const failed = results.filter(r => !r.success)
    const warnings = results.filter(r => r.hasWarnings)

    logger.success(`${successful.length} valid`)
    if (warnings.length > 0) {
      logger.warning(`${warnings.length} with warnings`)
    }
    if (failed.length > 0) {
      logger.error(`${failed.length} with errors`)
      failed.forEach((r) => {
        logger.log(`  - ${r.atlas}`)
      })
      process.exitCode = 1
    }
    if (registryErrors.length > 0) {
      logger.error(`configs/atlas-registry.json with ${registryErrors.length} errors`)
      process.exitCode = 1
    }
    if (declarationErrors.length > 0) {
      logger.error(`configs/presets with ${declarationErrors.length} errors`)
      process.exitCode = 1
    }
    if (coastlineErrors.length > 0) {
      logger.error(`configs/coastlines.json with ${coastlineErrors.length} errors`)
      process.exitCode = 1
    }
    if (explanationErrors.length > 0) {
      logger.error(`configs/explanations with ${explanationErrors.length} errors`)
      process.exitCode = 1
    }
    if (unBorderErrors.length > 0) {
      logger.error(`configs/un-borders.json with ${unBorderErrors.length} errors`)
      process.exitCode = 1
    }
  }
  else {
    const atlas = args[0]
    if (atlas && !(await validateAtlas(atlas)).success) {
      process.exitCode = 1
    }
  }
}

main().catch((error: Error) => {
  logger.error(`${error.message}`)
  if (process.env.DEBUG) {
    console.error(error)
  }
  process.exit(1)
})
