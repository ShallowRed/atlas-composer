// The composite-custom keys are produced on commit afe1525, except the usa/composite-custom key, produced on the commit
// "fix(registry): declare every preset of configs/presets once", the points of FR-RE in the france/composite-custom key,
// produced on the commit "fix(atlases): widen the bounds of Réunion to cover the whole island", the points of FR-MET,
// FR-GP, FR-MQ, FR-GF, FR-WF and FR-NC in this key, produced on the commit
// "fix(presets): show wallis and cover the coasts of france", the points of FR-MF and FR-BL in this key, produced on the
// commit "feat(presets): show saint-martin in the default map of france", the composite-custom keys of Portugal and
// Spain, produced on the commit "fix(presets): place the conics of the composite presets on an upright globe", and the
// composite-custom keys of each atlas added since, produced on the commit "feat(atlases): add the <atlas> atlas", and the
// europe/composite-custom key, produced on the commit
// "feat(presets): fit the frame of the europe presets", and, outside France, the points of the
// territories that the commit "fix(atlases): cover every coast and center the prince edward islands" changes, produced on
// that commit, the points of the territories that the commit
// "feat(geodata): give the island territories the coast of the usgs" changes, produced on that commit, and those of FJ-CR
// and BR-SPP, produced on the commit "feat(presets): enlarge ceva-i-ra and saint peter and saint paul",
// and the japan/composite-custom key, produced on the commit "feat(presets): open japan on its inhabited islands",
// and the points of XK, produced on the commit "feat(atlases): add kosovo to the atlas of europe",
// and those of CY-N, produced on the commit "feat(atlases): draw the areas without a country code";
// regenerate a key only on the commit that produced it.
import type { Point } from '@/__tests__/composite-utils'
import type { AtlasId } from '@/types/branded'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { afterAll, expect, it } from 'vitest'
import atlasRegistry from '#configs/atlas-registry.json'
import { buildApplicationComposite, distance, pointsInBounds, startApplication } from '@/__tests__/composite-utils'
import { getAtlasConfig } from '@/core/atlases/registry'
import { isZoneCode } from '@/core/zones'
import { useCompositionStore } from '@/stores/composition'
import { useCompositionEntriesStore } from '@/stores/composition-entries'

type Bounds = [Point, Point]
type Rendering = Record<string, Array<Point | null>>

const TOLERANCE = 1e-6
const FIXTURE = 'src/__tests__/fixtures/view-rendering.json'
const UPDATE = process.env.UPDATE_VIEW_RENDERING === '1'

// The atlases that have a layout: the atlas of the free world has none
const cases = atlasRegistry.atlases
  .filter(atlas => atlas.presets.length > 0)
  .map(atlas => ({ atlasId: atlas.id as AtlasId }))

const reference: Record<string, Rendering> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'))

async function openAtlas(atlasId: AtlasId) {
  await startApplication(atlasId)

  const result = await useCompositionStore().initializeAtlas()
  if (!result.ok) {
    throw new Error(JSON.stringify(result.error))
  }
}

function renderLayout(atlasId: AtlasId): Rendering {
  const atlasConfig = getAtlasConfig(atlasId)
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
;(UPDATE ? it.skip : it)('holds one key by atlas that has a layout', () => {
  expect(Object.keys(reference).sort()).toEqual(cases.map(({ atlasId }) => `${atlasId}/composite-custom`).sort())
})

it.each(cases)('$atlasId keeps the rendering of its default layout', async ({ atlasId }) => {
  await openAtlas(atlasId)
  const rendering = renderLayout(atlasId)

  const key = `${atlasId}/composite-custom`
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
