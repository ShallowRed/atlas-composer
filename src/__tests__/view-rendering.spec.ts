// The fixture holds the drawing of the default layout of each atlas. Regenerate the points that a change moves on purpose, and
// restore the others: see "Tests and references" in docs/development.md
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
