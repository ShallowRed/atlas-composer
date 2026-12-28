import type { MultiLineString, Topology } from 'topojson-specification'
import type { Position } from '../../packages/preset-library/src/rewind.js'
import { readFile } from 'node:fs/promises'
import { feature } from 'topojson-client'
import { expect, it } from 'vitest'
import { loadConfig } from '#scripts/config/loader'
import { prepareAtlasData } from '#scripts/geodata/prepare'
import { readWorldData } from '#scripts/utils/ne-data'
import { holds, kilometers, nearestOnEdge } from '../../packages/preset-library/src/polygons.js'
import { polygonsOf } from '../../packages/preset-library/src/rewind.js'

// A step of the grid of the file is 12 m
const TOLERANCE_KM = 0.02

it('ends the boundaries of the departments on another boundary, or at the coast or the border of the Hexagon and Corsica', async () => {
  const topology = JSON.parse(await readFile('src/public/france-departments.json', 'utf8')) as Topology<{ departments: MultiLineString }>
  const lines = feature(topology, topology.objects.departments).geometry.coordinates as Position[][]
  const config = await loadConfig('france')
  const { territories } = prepareAtlasData(config, await readWorldData('10m'), { resolution: '10m', created: '', ruleTopology: await readWorldData('50m') })
  const polygons = polygonsOf(territories.features.find(({ properties }) => properties.code === 'FR-MET')!.geometry)

  const uses = new Map<string, number>()
  lines.flat().map(String).forEach(point => uses.set(point, (uses.get(point) ?? 0) + 1))
  const isOnLand = (end: Position) => {
    const polygon = polygons.find(candidate => holds(candidate, end))
    return polygon !== undefined && !polygon.some(ring => ring.slice(1).some((to, index) => kilometers(end, nearestOnEdge(end, ring[index]!, to)) < TOLERANCE_KM))
  }

  expect(lines.length).toBeGreaterThan(100)
  expect(lines.flatMap(line => [line[0]!, line.at(-1)!]).filter(end => uses.get(String(end)) === 1 && isOnLand(end))).toEqual([])
})
