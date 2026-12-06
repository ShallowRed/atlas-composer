import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { BuiltComposite, ClipExtent, Point } from '@/__tests__/composite-utils'
import type { AtlasId } from '@/types/branded'
import { validateConfig } from '@atlas-composer/specification'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildApplicationComposite, distance, gridAcrossBounds, importIntoApplication, loadCompositeWithLoader, loadPresetIntoApplication, loadWithLoader, openCompositeWithContours, pointsInBounds } from '@/__tests__/composite-utils'
import { readAtlasConfig, readCompositeSources } from '@/__tests__/test-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { useCompositionStore } from '@/stores/composition'

const TOLERANCE = 1e-6

describe.each(readCompositeSources())('$id', ({ atlasId, json, config, presetId }) => {
  const deviations = new Map<string, number>()

  beforeAll(async () => {
    const importedPoints = new Map<string, Array<Point | null>>()
    const imported = await importIntoApplication(json)
    for (const territory of config.territories) {
      importedPoints.set(territory.code, pointsInBounds(territory.bounds!).map(point => imported.project(territory.code, point)))
    }
    const exported = JSON.parse(JSON.stringify(imported.exportToJSON())) as CompositeProjectionConfig

    const loadedPoints = new Map<string, Array<Point | null>>()
    if (presetId) {
      const loaded = await loadPresetIntoApplication(atlasId, presetId)
      for (const territory of config.territories) {
        loadedPoints.set(territory.code, pointsInBounds(territory.bounds!).map(point => loaded.project(territory.code, point)))
      }
    }

    for (const territory of config.territories) {
      const fromPreset = loadWithLoader(config, territory.code)
      const fromExport = loadWithLoader(exported, territory.code)
      const reference = importedPoints.get(territory.code)!
      const loaded = loadedPoints.get(territory.code)

      const deviation = Math.max(...pointsInBounds(territory.bounds!).flatMap((point, i) => [
        distance(reference[i]!, fromPreset(point)),
        distance(reference[i]!, fromExport(point)),
        ...(loaded ? [distance(reference[i]!, loaded[i]!)] : []),
      ]))
      deviations.set(territory.code, deviation)
    }
  })

  it.each(config.territories.map(({ code }) => code))('%s', (code) => {
    expect(deviations.get(code)).toBeLessThanOrEqual(TOLERANCE)
  })
})

const ANGLE_TOLERANCE = 1e-6

function samePoint(a: Point | null, b: Point | null, tolerance: number): boolean {
  return a === null || b === null ? a === b : Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance
}

function sameClipExtent(a: ClipExtent, b: ClipExtent): boolean {
  return a === null || b === null ? a === b : a.every((corner, i) => samePoint(corner, b[i]!, TOLERANCE))
}

// The differences of a composite of the application with the loader: the clipExtent of each code, then the projection and the inverse of a grid across each box
function compareWithLoader(
  application: BuiltComposite,
  reference: BuiltComposite,
  codes: readonly string[],
  boxes: ReadonlyArray<{ code: string, source: string, bounds: [Point, Point] }>,
): Array<[code: string, failure: string]> {
  const failures: Array<[string, string]> = []
  for (const code of codes) {
    if (!sameClipExtent(application.clipExtents.get(code) ?? null, reference.clipExtents.get(code) ?? null)) {
      failures.push([code, 'clipExtent'])
    }
  }
  for (const { code, source, bounds } of boxes) {
    for (const point of gridAcrossBounds(bounds)) {
      const projected = application.project(point)
      const expected = reference.project(point)
      if (!samePoint(projected, expected, TOLERANCE)) {
        failures.push([code, `${source} ${point} projects to ${projected}, loader ${expected}`])
      }
      else if (projected && !samePoint(application.invert(projected), reference.invert(expected!), ANGLE_TOLERANCE)) {
        failures.push([code, `${source} ${point} inverts to ${application.invert(projected)}, loader ${reference.invert(expected!)}`])
      }
    }
  }
  return failures
}

// The composite of the application routes, inverts and clips each point as the loader does, inside and outside each box
describe.each(readCompositeSources())('$id, composite', ({ atlasId, json, config, presetId }) => {
  const { territories: declared } = readAtlasConfig<{ territories: Array<{ code: string }> | string }>(atlasId)
  const catalogueCodes = Array.isArray(declared) ? declared.map(({ code }) => code) : []
  const codes = [...new Set([...config.territories.map(({ code }) => code), ...catalogueCodes])]
  const failures = new Map<string, string[]>(codes.map(code => [code, []]))

  beforeAll(async () => {
    const reference = loadCompositeWithLoader(config)
    const applications: Array<[string, BuiltComposite]> = [['import', (await importIntoApplication(json, config.canvasDimensions)).composite(config.canvasDimensions)]]
    if (presetId) {
      applications.push(['preset', (await loadPresetIntoApplication(atlasId, presetId)).composite(config.canvasDimensions)])
    }
    const catalogue = getAtlasConfig(atlasId).compositeTerritories?.territories ?? []
    const boxes = [
      ...config.territories.filter(({ bounds }) => bounds).map(({ code, bounds }) => ({ code, source: 'file', bounds: bounds as [Point, Point] })),
      ...catalogue.map(({ code, bounds }) => ({ code, source: 'catalogue', bounds: bounds as [Point, Point] })),
    ]

    for (const [path, application] of applications) {
      for (const [code, failure] of compareWithLoader(application, reference, config.territories.map(({ code }) => code), boxes)) {
        failures.get(code)!.push(`${path}: ${failure}`)
      }
    }
  })

  it.each(codes)('%s', (code) => {
    expect(failures.get(code)).toEqual([])
  })
})

// A composition with traced zones exports a file that the loader reads, and that routes, inverts and clips each point as the application does
describe('france with two traced zones, composite', () => {
  const failures: string[] = []
  let exported: CompositeProjectionConfig

  beforeAll(async () => {
    await openCompositeWithContours('france' as AtlasId)
    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    useCompositionStore().addZone([[-62, 14.3], [-60.8, 16.6]])
    const application = buildApplicationComposite('france' as AtlasId)
    exported = JSON.parse(JSON.stringify(application.exportToJSON())) as CompositeProjectionConfig
    const reference = loadCompositeWithLoader(exported)
    const boxes = exported.territories.filter(({ bounds }) => bounds).map(({ code, bounds }) => ({ code, source: 'file', bounds: bounds as [Point, Point] }))
    failures.push(...compareWithLoader(application.composite(exported.canvasDimensions), reference, exported.territories.map(({ code }) => code), boxes)
      .map(([code, failure]) => `${code}: ${failure}`))
  })

  it('exports a valid file with each zone, its name and its box, the zones first', () => {
    expect(validateConfig(exported)).toMatchObject({ valid: true, errors: [] })
    expect(exported.metadata.atlasId).toBe('france')
    expect(exported.territories.slice(0, 2)).toMatchObject([
      { code: 'ZZ-1', name: { en: 'Zone 1', fr: 'Zone 1' }, bounds: [[5, 43.5], [16, 48.5]] },
      { code: 'ZZ-2', name: { en: 'Zone 2', fr: 'Zone 2' }, bounds: [[-62, 14.3], [-60.8, 16.6]] },
    ])
  })

  it('draws and routes each point as the loader does', () => {
    expect(failures).toEqual([])
  })
})
