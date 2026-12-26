import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { BuiltComposite, ClipExtent, Point } from '@/__tests__/composite-utils'
import type { AtlasId } from '@/types/branded'
import { validateConfig } from '@atlas-composer/specification'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildApplicationComposite, distance, gridAcrossBounds, importIntoApplication, loadCompositeWithLoader, loadPresetIntoApplication, loadWithLoader, openCompositeWithContours, openFreeWorldWithCartographer, pointsInBounds } from '@/__tests__/composite-utils'
import { readAtlasConfig, readCompositeSources } from '@/__tests__/test-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { CompositeImportService } from '@/services/export/composite-import-service'
import { useCompositionStore } from '@/stores/composition'
import { useGeoDataStore } from '@/stores/geoData'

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
describe('france with two traced zones and an inset, composite', () => {
  const failures: string[] = []
  let exported: CompositeProjectionConfig

  beforeAll(async () => {
    await openCompositeWithContours('france' as AtlasId)
    useCompositionStore().addZone([[5, 43.5], [16, 48.5]])
    useCompositionStore().addZone([[-62, 14.3], [-60.8, 16.6]])
    // Its cell widens the canvas
    useCompositionStore().addZone([[1.45, 48.12], [3.56, 49.24]])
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
    expect(exported.canvasDimensions.width).toBeGreaterThan(960)
    expect(exported.territories.slice(0, 3)).toMatchObject([
      { code: 'ZZ-1', name: { en: 'Zone 1', fr: 'Zone 1' }, bounds: [[5, 43.5], [16, 48.5]] },
      { code: 'ZZ-2', name: { en: 'Zone 2', fr: 'Zone 2' }, bounds: [[-62, 14.3], [-60.8, 16.6]] },
      { code: 'ZZ-3', name: { en: 'Zone 3', fr: 'Zone 3' }, bounds: [[1.45, 48.12], [3.56, 49.24]] },
    ])
  })

  it('draws and routes each point as the loader does', () => {
    expect(failures).toEqual([])
  })
})

// From the Alps to Hawaii, then Japan, taller than wide beyond 90° of longitude
const ZONES: Array<[Point, Point]> = [
  [[5, 43.5], [16, 48.5]],
  [[-25, 63], [-13, 67]],
  [[43, -26], [51, -11.5]],
  [[55.2, -21.4], [55.9, -20.8]],
  [[10, 76], [34, 81]],
  [[-62, 14.3], [-60.8, 16.6]],
  [[135, 33], [141, 37]],
  [[166, -47.5], [179, -34]],
  [[-76, -55], [-63, -40]],
  [[-160.5, 18.8], [-154.7, 22.3]],
  [[139, 30], [146, 46]],
]

describe('the free world with traced zones, composite', () => {
  const failures: string[] = []
  let exported: CompositeProjectionConfig

  beforeAll(async () => {
    await openFreeWorldWithCartographer()
    for (const bounds of ZONES) {
      useCompositionStore().addZone(bounds)
    }
    const application = buildApplicationComposite('world' as AtlasId)
    exported = JSON.parse(JSON.stringify(application.exportToJSON())) as CompositeProjectionConfig
    const boxes = exported.territories.map(({ code, bounds }) => ({ code, source: 'file', bounds: bounds as [Point, Point] }))
    failures.push(...compareWithLoader(application.composite(exported.canvasDimensions), loadCompositeWithLoader(exported), exported.territories.map(({ code }) => code), boxes)
      .map(([code, failure]) => `${code}: ${failure}`))
  })

  it('exports a valid file of the atlas world with the zones', () => {
    expect(validateConfig(exported)).toMatchObject({ valid: true, errors: [] })
    expect(exported.metadata.atlasId).toBe('world')
    expect(exported.territories.map(({ code }) => code).sort()).toEqual(ZONES.map((_, index) => `ZZ-${index + 1}`).sort())
  })

  it('draws and routes each point as the loader does', () => {
    expect(failures).toEqual([])
  })

  it('gives back the same zones, names and boxes once imported in the free world and exported again', async () => {
    await openFreeWorldWithCartographer()
    const read = CompositeImportService.importFromJSON(JSON.stringify(exported), { atlasConfig: getAtlasConfig('world' as AtlasId), canvasDimensions: exported.canvasDimensions })
    if (!read.ok) {
      throw new Error(read.error.code)
    }
    expect(await useCompositionStore().importConfiguration(read.value)).toMatchObject({ ok: true })
    const again = JSON.parse(JSON.stringify(buildApplicationComposite('world' as AtlasId).exportToJSON())) as CompositeProjectionConfig

    expect(again.territories.map(({ code, name, bounds }) => ({ code, name, bounds })))
      .toEqual(exported.territories.map(({ code, name, bounds }) => ({ code, name, bounds })))
  })
})

describe('the free world with a main map, composite', () => {
  const CARIBBEAN: [Point, Point] = [[-90, 7], [-58, 28]]
  const LESSER_ANTILLES: [Point, Point] = [[-63, 14], [-60, 18]]
  const GUADELOUPE: [Point, Point] = [[-62, 15.8], [-61, 16.6]]
  const ICELAND: [Point, Point] = [[-25, 63], [-13, 67]]
  // Larger than the Caribbean
  const AUSTRALIA: [Point, Point] = [[112, -44], [154, -10]]
  const HAVANA: Point = [-82.4, 23.1]

  async function exportWithMainMap(mainMap: [Point, Point]) {
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const codes = new Map([CARIBBEAN, GUADELOUPE, AUSTRALIA, LESSER_ANTILLES, ICELAND].map(bounds => [bounds, compositionStore.addZone(bounds)]))
    compositionStore.recomposeProposal({ mainMap: codes.get(mainMap) })
    compositionStore.recomposeProposal({ arrangement: 'insets-bottom' })

    const application = buildApplicationComposite('world' as AtlasId)
    const exported = JSON.parse(JSON.stringify(application.exportToJSON())) as CompositeProjectionConfig
    const loaded = loadCompositeWithLoader(exported)
    const boxes = [...codes].map(([bounds, code]) => ({ code, source: 'zone', bounds }))
    const failures = compareWithLoader(application.composite(exported.canvasDimensions), loaded, [...codes.values()], boxes)
    // The frames are apart: the one that holds the projected point tells the zone that received it
    const boxOf = (point: Point) => {
      const projected = loaded.project(point)
      const holder = projected && [...codes].find(([, code]) => {
        const [[left, top], [right, bottom]] = loaded.clipExtents.get(code)!
        return projected[0] >= left && projected[0] <= right && projected[1] >= top && projected[1] <= bottom
      })
      return holder ? holder[0] : null
    }
    return { exported, failures, boxOf, codes }
  }

  it('exports a valid file whose last territory is the main map, and sends each place to the smallest zone that holds it, else to the main map', async () => {
    const { exported, failures, boxOf, codes } = await exportWithMainMap(CARIBBEAN)

    expect(validateConfig(exported)).toMatchObject({ valid: true, errors: [] })
    expect(exported.territories.at(-1)).toMatchObject({ code: codes.get(CARIBBEAN), bounds: [[-180, -90], [180, 90]] })
    expect(exported.territories.some(territory => 'traced' in territory)).toBe(false)
    expect(failures).toEqual([])
    expect(pointsInBounds(GUADELOUPE).every(point => boxOf(point) === GUADELOUPE)).toBe(true)
    expect(boxOf([-60.98, 14.01])).toBe(LESSER_ANTILLES)
    expect(boxOf([134, -25])).toBe(AUSTRALIA)
    expect(boxOf(HAVANA)).toBe(CARIBBEAN)
    expect(boxOf([139.7, 35.7])).toBeNull()
  })

  it('sends a place of the main map to it, and the places around it to a zone that contains it', async () => {
    const { failures, boxOf } = await exportWithMainMap(GUADELOUPE)

    expect(failures).toEqual([])
    expect(pointsInBounds(GUADELOUPE).every(point => boxOf(point) === GUADELOUPE)).toBe(true)
    expect(boxOf(HAVANA)).toBe(CARIBBEAN)
  })
})

// The state of the editor in a file changes neither the routing, nor the inversion, nor the clipping of the loader
describe('the free world with a main map and an unchecked zone, with the state of the editor', () => {
  const failures: string[] = []
  let exported: CompositeProjectionConfig

  beforeAll(async () => {
    await openFreeWorldWithCartographer()
    const compositionStore = useCompositionStore()
    const codes = ZONES.slice(0, 4).map(bounds => compositionStore.addZone(bounds))
    compositionStore.recomposeProposal({ mainMap: codes[0] })
    compositionStore.removeTerritoryFromComposite(codes[3]!)
    const read = useGeoDataStore().exportConfiguration()
    if (!read.ok) {
      throw new Error(read.error.code)
    }
    exported = JSON.parse(JSON.stringify(read.value)) as CompositeProjectionConfig
    const { editor: _editor, ...withoutEditor } = exported
    const activeCodes = exported.territories.map(({ code }) => code)
    const boxes = exported.territories.map(({ code, bounds }) => ({ code, source: 'file', bounds: bounds as [Point, Point] }))
    const loaded = loadCompositeWithLoader(exported)
    failures.push(
      ...compareWithLoader(loaded, loadCompositeWithLoader(withoutEditor), activeCodes, boxes).map(([code, failure]) => `without editor ${code}: ${failure}`),
      ...compareWithLoader(buildApplicationComposite('world' as AtlasId).composite(exported.canvasDimensions), loaded, activeCodes, boxes).map(([code, failure]) => `application ${code}: ${failure}`),
    )
  })

  it('exports a valid file with the unchecked zone, the traced main map and the proposal', () => {
    expect(validateConfig(exported)).toMatchObject({ valid: true, errors: [] })
    expect(exported.editor).toMatchObject({ uncheckedTerritories: [{ code: 'ZZ-4' }], tracedMainMap: { code: 'ZZ-1' }, proposal: { arrangement: 'insets-right' } })
  })

  it('draws and routes each point as the loader does, with or without the state of the editor', () => {
    expect(failures).toEqual([])
  })
})
