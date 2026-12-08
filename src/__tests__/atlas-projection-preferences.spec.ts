import type { JSONAtlasConfig } from '#types'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { projectionRegistry } from '@/core/projections/registry'

const ATLASES_DIRECTORY = 'configs/atlases'

const recommendedProjections = readdirSync(ATLASES_DIRECTORY)
  .map(file => JSON.parse(readFileSync(`${ATLASES_DIRECTORY}/${file}`, 'utf8')) as JSONAtlasConfig)
  .flatMap(({ id, projectionPreferences }) => (projectionPreferences?.recommended ?? []).map(projection => [id, projection] as const))

describe('projection preferences of the atlases', () => {
  it.each(recommendedProjections)('%s recommends %s, the id of a definition', (_, projection) => {
    expect(projectionRegistry.get(projection)?.id).toBe(projection)
  })
})
