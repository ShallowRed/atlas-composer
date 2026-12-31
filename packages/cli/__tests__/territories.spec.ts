// @vitest-environment node
import type { AreaGeometry, Ring } from '@atlas-composer/preset-library'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { failureOf, run, warningsOf } from './cli'
import { ringsOf, signedArea, vertexCount } from './geometry'

describe('atlas-composer territories', () => {
  const output = run(['territories', 'world'])
  const collection = JSON.parse(output) as { features: Array<{ properties: { code: string }, geometry: AreaGeometry }> }
  const polygons = collection.features.flatMap(feature => ringsOf(feature.geometry))

  it('should write every country of Natural Earth', () => {
    expect(collection.features.length).toBeGreaterThan(200)
  })

  it('should keep the longitudes within -180 and 180, with the rings cut at the antimeridian', () => {
    const longitudes = polygons.flat().flat().map(([longitude]) => longitude!)
    expect(Math.min(...longitudes)).toBeGreaterThanOrEqual(-180)
    expect(Math.max(...longitudes)).toBeLessThanOrEqual(180)

    const russia = collection.features.find(feature => feature.properties.code === 'WD-643')!
    const touchesAntimeridian = (ring: Ring) => ring.some(([longitude]) => Math.abs(longitude!) === 180)
    expect(ringsOf(russia.geometry).filter(([exterior]) => touchesAntimeridian(exterior!)).length).toBeGreaterThanOrEqual(2)
  })

  it('should orient the exterior rings counterclockwise and the holes clockwise, as RFC 7946 asks', () => {
    for (const [exterior, ...holes] of polygons) {
      expect(signedArea(exterior!)).toBeGreaterThan(0)
      for (const hole of holes)
        expect(signedArea(hole)).toBeLessThan(0)
    }
  })

  it('should keep a hole in the polygon that it pierces', () => {
    // Lesotho in South Africa
    const southAfrica = collection.features.find(feature => feature.properties.code === 'WD-710')!
    expect(ringsOf(southAfrica.geometry).filter(polygon => polygon.length === 2)).toHaveLength(1)
  })

  it('should keep the two ends of a run of vertices along the antimeridian', () => {
    for (const ring of polygons.flat()) {
      const onAntimeridian = ring.slice(0, -1).map(([longitude]) => Math.abs(longitude!) === 180)
      const runOfThree = onAntimeridian.some((on, index) => on && onAntimeridian.at(index - 1) && onAntimeridian.at(index - 2))
      expect(runOfThree).toBe(false)
      expect(ring.some(([longitude]) => 180 - Math.abs(longitude!) > 0 && 180 - Math.abs(longitude!) < 1e-3)).toBe(false)
    }
  })

  it('should leave a feature without the id member of the built territory', () => {
    expect(collection.features.every(feature => !('id' in feature))).toBe(true)
    expect(collection.features[0]!.properties).toHaveProperty('id')
  })

  it('should name the territories without polygon at 50m, whose islands Natural Earth draws at 10m only', () => {
    expect(warningsOf(['territories', 'brazil'])).toBe('Left out, without polygon at 50m, drawn at 10m: BR-FN, BR-TMV\n')
    expect(warningsOf(['territories', 'brazil', '--resolution', '10m'])).toBe('')
  })

  it('should read the geometries of --data by the code of the territory', () => {
    const directory = mkdtempSync(join(tmpdir(), 'atlas-composer-cli-'))
    const data = join(directory, 'data.json')
    const square = [[[-9, 37], [-9, 42], [-6, 42], [-6, 37], [-9, 37]]]
    writeFileSync(data, JSON.stringify(['PT-CONT', 'PT-30', 'PT-20'].map(code =>
      ({ type: 'Feature', properties: { code }, geometry: { type: 'Polygon', coordinates: square } }))))

    const written = JSON.parse(run(['territories', 'portugal', '--data', data])) as typeof collection
    rmSync(directory, { recursive: true, force: true })

    expect(written.features.map(feature => feature.properties.code)).toEqual(['PT-CONT', 'PT-30', 'PT-20'])
    const [[exterior]] = ringsOf(written.features[0]!.geometry)
    expect(exterior).toHaveLength(5)
    expect(signedArea(exterior!)).toBeCloseTo(30)
  })

  it('should build an atlas with extraction rules at 10m, with more vertices than at 50m', () => {
    const portugal = (resolution: string) => JSON.parse(run(['territories', 'portugal', '--resolution', resolution])) as typeof collection

    expect(vertexCount(portugal('10m'))).toBeGreaterThan(2 * vertexCount(portugal('50m')))
  })

  it('should give the territories made of islands the coasts of the preset library at 10m', () => {
    const coasts = JSON.parse(readFileSync('configs/coastlines.json', 'utf8')) as typeof collection
    const written = JSON.parse(run(['territories', 'brazil', '--resolution', '10m'])) as typeof collection
    const polygonsOf = ({ features }: typeof collection, code: string) => ringsOf(features.find(({ properties }) => properties.code === code)!.geometry)

    for (const code of ['BR-FN', 'BR-SPP', 'BR-TMV']) {
      // The library orients the rings as d3-geo reads them, and the command as RFC 7946 asks
      const rounded = polygonsOf(written, code).map(polygon => polygon.map(ring => ring.map(position => position.map(value => Number(value.toFixed(5))))))
      expect(rounded, code).toEqual(polygonsOf(coasts, code).map(polygon => polygon.map(ring => [...ring].reverse())))
    }
  })

  it('should refuse --out and --coordinates', () => {
    expect(failureOf(['territories', 'portugal', '--out', 'portugal.geojson'])).toContain('standard output')
    expect(failureOf(['territories', 'portugal', '--coordinates', 'canvas'])).toContain('--coordinates')
  })

  it('should name the atlases for an unknown atlas', () => {
    expect(failureOf(['territories', 'atlantis'])).toContain('Unknown atlas "atlantis"')
  })
})
