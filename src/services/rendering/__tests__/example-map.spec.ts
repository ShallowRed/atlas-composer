import type { GeometryCollection, Topology } from 'topojson-specification'
import type { ExampleFrame } from '@/core/examples'
import { readFileSync } from 'node:fs'
import { feature } from 'topojson-client'
import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import { EXAMPLES } from '@/core/examples'
import { renderExampleMap } from '@/services/rendering/example-map'

const TERRITORY_OF_CODE: Record<string, Record<string, string>> = {
  'france-density': { 971: 'FR-GP', 972: 'FR-MQ', 973: 'FR-GF', 974: 'FR-RE', 976: 'FR-YT' },
  'portugal-density': { PT200: 'PT-20', PT300: 'PT-30' },
}
const MAINLAND: Record<string, string> = { 'france-density': 'FR-MET', 'portugal-density': 'PT-CONT' }

const COMPOSITE_SOURCES = readCompositeSources()

function pathExtent(d: string): [number, number, number, number] {
  const numbers = d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g)!.map(Number)
  const xs = numbers.filter((_, index) => index % 2 === 0)
  const ys = numbers.filter((_, index) => index % 2 === 1)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

function contains(frame: ExampleFrame, [x0, y0, x1, y1]: [number, number, number, number]): boolean {
  const tolerance = 1
  return x0 >= frame.x - tolerance && y0 >= frame.y - tolerance
    && x1 <= frame.x + frame.width + tolerance && y1 <= frame.y + frame.height + tolerance
}

describe('renderExampleMap', () => {
  it.each(EXAMPLES.map(example => [example.id, example] as const))('%s draws each feature in the clamped frame of its territory, and the borders', (_id, example) => {
    const topology = JSON.parse(readFileSync(`src/public/${example.dataPath}`, 'utf8')) as Topology
    const config = COMPOSITE_SOURCES.find(source => source.presetId === example.presetId)!.config
    const map = renderExampleMap(config, topology, example)
    const frameOf = new Map(map.frames.map(frame => [frame.code, frame]))
    const entities = feature(topology, topology.objects.entities as GeometryCollection<{ code: string }>).features

    expect(map.features).toHaveLength(entities.length)
    expect(map.borders.inner).not.toBe('')
    expect(map.borders.group).not.toBe('')
    expect(map.borders.outline).not.toBe('')
    for (const frame of map.frames) {
      expect(frame.x).toBeGreaterThanOrEqual(0)
      expect(frame.y).toBeGreaterThanOrEqual(0)
      expect(frame.x + frame.width).toBeLessThanOrEqual(config.canvasDimensions.width)
      expect(frame.y + frame.height).toBeLessThanOrEqual(config.canvasDimensions.height)
    }
    entities.forEach((entity, index) => {
      const code = String(entity.properties?.code)
      const territory = TERRITORY_OF_CODE[example.id]![code] ?? MAINLAND[example.id]!
      expect(contains(frameOf.get(territory)!, pathExtent(map.features[index]!.path)), `${code} in ${territory}`).toBe(true)
    })
  })

  it('draws neutral contours only in frames without department entities, deduplicates shared frames, and computes unclipped scale ratios on France presets', () => {
    const france = EXAMPLES.find(example => example.id === 'france-density')!
    const topology = JSON.parse(readFileSync(`src/public/${france.dataPath}`, 'utf8')) as Topology
    const contours = readAtlasContours('france')

    const standardConfig = COMPOSITE_SOURCES.find(source => source.presetId === 'france-departments-equal')!.config
    const standard = renderExampleMap(standardConfig, topology, france, contours)
    expect(standard.neutralTerritories).toEqual([])
    expect(standard.scaleRatios).toHaveLength(6)
    expect(standard.scaleRatios?.find(entry => entry.code === 'FR-MET')?.ratio).toBe(1)

    const proportionalConfig = withEmptyFrame(COMPOSITE_SOURCES.find(source => source.presetId === 'france-inhabited-equal')!.config)
    const proportional = renderExampleMap(proportionalConfig, topology, france, contours)
    const frameCodes = proportional.frames.map(frame => frame.code)
    expect(frameCodes).not.toContain('FR-TF')
    expect(frameCodes).not.toContain('FR-BL')
    expect(frameCodes).toContain('FR-MF')

    const neutralCodes = (proportional.neutralTerritories ?? []).map(territory => territory.code)
    expect(neutralCodes).toContain('FR-NC')
    expect(neutralCodes).toContain('FR-PF')
    expect(neutralCodes).toContain('FR-PM')
    expect(neutralCodes).toContain('FR-WF')
    expect(neutralCodes).toContain('FR-MF')
    expect(neutralCodes).toContain('FR-BL')
    for (const covered of ['FR-MET', 'FR-GP', 'FR-MQ', 'FR-GF', 'FR-RE', 'FR-YT', 'FR-TF']) {
      expect(neutralCodes).not.toContain(covered)
    }

    expect(proportional.scaleRatios?.map(entry => entry.code)).not.toContain('FR-TF')
    expect(proportional.scaleRatios?.find(entry => entry.code === 'FR-MET')?.ratio).toBe(1)
    const polynesiaRatio = proportional.scaleRatios?.find(entry => entry.code === 'FR-PF')?.ratio ?? 0
    expect(polynesiaRatio).toBeGreaterThan(0.95)
    expect(polynesiaRatio).toBeLessThan(1.25)
  })
})
