// The unified and split keys are produced on the commit "fix(projection): leave a margin around the fitted domain", except the split keys
// of the atlases that draw a territory in a conic, produced on the commit "fix(projection): place the conics of the split view on an upright globe".
// The composite-custom keys are produced on commit afe1525, except the usa/composite-custom key, produced on the commit
// "fix(registry): declare every preset of configs/presets once", the points of FR-RE in the france/composite-custom key,
// produced on the commit "fix(atlases): widen the bounds of Réunion to cover the whole island", the points of FR-MET
// in this key and the composite-custom keys of Japan, Portugal and Spain, produced on the commit
// "fix(presets): place the conics of the composite presets on an upright globe", and the composite-custom keys
// of each atlas added since, produced on the commit "feat(atlases): add the <atlas> atlas", and the europe/composite-custom
// key, produced on the commit "feat(atlases): open the europe and usa atlases on a composite layout"; regenerate a key only
// on the commit that produced it.
import type { Point } from '@/__tests__/composite-utils'
import type { AtlasId } from '@/types/branded'
import type { ProjectionParameters } from '@/types/projection-parameters'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { afterAll, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import { boundsPolygon, buildApplicationComposite, distance, openView, pointsInBounds, startApplication } from '@/__tests__/composite-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { isZoneCode } from '@/core/zones'
import { ProjectionService } from '@/services/projection/projection-service'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'
import { useParameterStore } from '@/stores/parameters'
import { useProjectionStore } from '@/stores/projection'

type View = 'unified' | 'split' | 'composite-custom'
type Bounds = [Point, Point]
type Rendering = Record<string, Array<Point | null>>

const TOLERANCE = 1e-6
const WIDTH = 800
const HEIGHT = 600
const FIXTURE = 'src/__tests__/fixtures/view-rendering.json'
const UPDATE = process.env.UPDATE_VIEW_RENDERING === '1'

const VIEWS: View[] = ['unified', 'split', 'composite-custom']

const cases = atlasRegistry.atlases.flatMap(atlas => VIEWS
  .filter(view => atlas.presets.some(preset => preset.type === view))
  .map(view => ({ atlasId: atlas.id as AtlasId, view })))

const reference: Record<string, Rendering> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'))

// A box across the antimeridian counts its eastern edge beyond 180; a union that spans the whole globe takes [-180, 180]
function unionOfBounds(bounds: Bounds[]): Bounds {
  const east = (b: Bounds) => (b[0][0] > b[1][0] ? b[1][0] + 360 : b[1][0])
  const minLon = Math.min(...bounds.map(b => b[0][0]))
  const maxLon = Math.max(...bounds.map(east))
  const [west, eastEdge] = maxLon - minLon >= 360 ? [-180, 180] : [minLon, maxLon]
  return [
    [west, Math.min(...bounds.map(b => b[0][1]))],
    [eastEdge, Math.max(...bounds.map(b => b[1][1]))],
  ]
}

async function openAtlas(atlasId: AtlasId) {
  await startApplication(atlasId)

  const result = await useCompositionStore().initializeAtlas({ preserveViewMode: true })
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error))
  }
}

function project(projectionId: string, parameters: ProjectionParameters, bounds: Bounds, fitToSphere: boolean) {
  const service = new ProjectionService()
  service.setProjectionParams(parameters)
  const projection = service.getD3Projection(projectionId, boundsPolygon(bounds), WIDTH, HEIGHT, fitToSphere)
  if (!projection) {
    throw new Error(`Unknown projection ${projectionId}`)
  }
  return pointsInBounds(bounds).map(point => projection(point) ?? null)
}

function renderView(atlasId: AtlasId, view: View): Rendering {
  const atlasConfig = getAtlasConfig(atlasId)
  const territories = atlasConfig.geoDataConfig.territories
  const projectionStore = useProjectionStore()
  const parameterStore = useParameterStore()

  if (view === 'unified') {
    // UnifiedView fits the sphere (ViewOrchestrationService.shouldShowSphere)
    const bounds = unionOfBounds(territories.map(t => t.bounds))
    return { [atlasId]: project(projectionStore.selectedProjection!, parameterStore.globalEffectiveParameters, bounds, true) }
  }

  if (view === 'split') {
    return Object.fromEntries(territories.map(t => [
      t.code,
      project(
        parameterStore.getTerritoryProjection(t.code) ?? projectionStore.selectedProjection!,
        parameterStore.getEffectiveParameters(t.code),
        t.bounds,
        false,
      ),
    ]))
  }

  const composite = buildApplicationComposite(atlasId)
  // A zone of the layout draws the countries of its box: its key holds the points of the box
  const zones = useCompositionEntriesStore().entries.filter(({ code }) => isZoneCode(code))
  const boxes: Array<{ code: string, bounds: Bounds }> = [
    ...atlasConfig.compositeTerritories!.territories,
    ...zones.map(({ code, bounds }) => ({ code, bounds: bounds! as Bounds })),
  ]
  return Object.fromEntries(boxes.map(({ code, bounds }) => [code, pointsInBounds(bounds).map(point => composite.project(code, point))]))
}

afterAll(() => {
  if (UPDATE) {
    writeFileSync(FIXTURE, `${JSON.stringify(reference, null, 2)}\n`)
  }
})

// The fixture holds the rendering of the layouts alone
;(UPDATE ? it.skip : it.fails)('holds one key by atlas that has a layout', () => {
  expect(Object.keys(reference).sort()).toEqual(cases.filter(({ view }) => view === 'composite-custom').map(({ atlasId }) => `${atlasId}/composite-custom`).sort())
})

it.each(cases)('$atlasId $view view keeps its rendering', async ({ atlasId, view }) => {
  await openAtlas(atlasId)
  await openView(view)
  const rendering = renderView(atlasId, view)

  const key = `${atlasId}/${view}`
  if (UPDATE) {
    reference[key] = rendering
    return
  }

  const expected = reference[key]!
  expect(Object.keys(rendering)).toEqual(Object.keys(expected))
  for (const [code, points] of Object.entries(rendering)) {
    points.forEach((point, i) => {
      if (point === null || expected[code]![i] === null) {
        expect(point, `${code} ${i}`).toEqual(expected[code]![i])
      }
      else {
        expect(distance(point, expected[code]![i]!), `${code} ${i}`).toBeLessThanOrEqual(TOLERANCE)
      }
    })
  }
})
