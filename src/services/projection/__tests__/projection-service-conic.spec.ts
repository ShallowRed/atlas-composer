import type { GeoConicProjection, GeoProjection } from 'd3-geo'
import type { ProjectionParameters } from '@/types/projection-parameters'
import { geoPath } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { ProjectionService } from '@/services/projection/projection-service'

const WIDTH = 800
const HEIGHT = 600
// d3 reads a clockwise ring as the inside of the polygon
const FRANCE: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[[-5, 42], [-5, 51], [9, 51], [9, 42], [-5, 42]]] }
const NEW_ZEALAND: GeoJSON.Polygon = { type: 'Polygon', coordinates: [[[166, -47], [166, -34], [179, -34], [179, -47], [166, -47]]] }
const SPHERE = { type: 'Sphere' } as const

function worldMap(id: string, parameters: ProjectionParameters, geometry = FRANCE) {
  const service = new ProjectionService()
  service.setProjectionParams(parameters)
  return service.getD3Projection(id, { type: 'Feature', properties: {}, geometry }, WIDTH, HEIGHT, true)!
}

// Along a standard parallel, the map keeps the lengths of the globe
function lengthRatio(projection: GeoProjection, [longitude, latitude]: [number, number]) {
  const [x0, y0] = projection([longitude, latitude])!
  const [x1, y1] = projection([longitude + 0.1, latitude])!
  const onGlobe = 0.1 * Math.PI / 180 * Math.cos(latitude * Math.PI / 180) * projection.scale()
  return Math.hypot(x1 - x0, y1 - y0) / onGlobe
}

describe('map of the sphere in a conic projection', () => {
  it.each(['conic-conformal', 'conic-equal-area', 'conic-equidistant'])('lays the parallels of %s on the latitudes of the globe', (id) => {
    const projection = worldMap(id, { rotate: [10, -45, 0], parallels: [45, 50] })

    expect(lengthRatio(projection, [-10, 45])).toBeCloseTo(1, 4)
  })

  const PARALLELS: [number, number][] = [[45, 50], [0, 60], [30, 30], [-30, 35], [-30, 30.1], [-30, 30], [0, 0], [-50, -45]]

  it.each(PARALLELS.flatMap(([south, north]) => [
    { atlas: 'France', geometry: FRANCE, south, north },
    { atlas: 'New Zealand', geometry: NEW_ZEALAND, south, north },
  ]))('shows $atlas whole in a conformal conic of parallels $south and $north', ({ geometry, south, north }) => {
    const projection = worldMap('conic-conformal', { rotate: [10, -45, 0], parallels: [south, north] }, geometry)
    const path = geoPath(projection)
    const [[left, top], [right, bottom]] = path.bounds(geometry)

    expect(Math.min(right - left, bottom - top)).toBeGreaterThan(8)
    expect(Math.min(left, top, WIDTH - right, HEIGHT - bottom)).toBeGreaterThan(0)
    expect(path(SPHERE)).not.toMatch(/NaN|Infinity/)
  })

  it.each([90, 150, 180, -170])('shows France whole in a conformal conic with a roll of %s degrees', (gamma) => {
    const path = geoPath(worldMap('conic-conformal', { rotate: [10, -45, gamma], parallels: [45, 50] }))
    const [[left, top], [right, bottom]] = path.bounds(FRANCE)

    expect(Math.min(left, top, WIDTH - right, HEIGHT - bottom)).toBeGreaterThan(0)
  })

  it('moves the map without a jump when the parallels become opposite', () => {
    const [before, opposite, after] = [29.9, 30, 30.1].map((north) => {
      const projection = worldMap('conic-conformal', { rotate: [10, -45, 0], parallels: [-30, north] })
      return projection([-10, 45])!
    })

    expect(Math.hypot(before![0] - opposite![0], before![1] - opposite![1])).toBeLessThan(5)
    expect(Math.hypot(after![0] - opposite![0], after![1] - opposite![1])).toBeLessThan(5)
  })

  it('gives the same parallels to every target point', () => {
    const parallels = ([[10, -45, 0], [-173, 41, 0], [0, 0, 0]] as const).map(rotate => (worldMap('conic-conformal', { rotate: [...rotate] }) as GeoConicProjection).parallels())

    expect(parallels).toEqual([[44, 49], [44, 49], [44, 49]].map(pair => pair.map(value => expect.closeTo(value, 9))))
  })
})

it('lays the parallels of the map of a territory on the latitudes of the globe', () => {
  const service = new ProjectionService()
  service.setProjectionParams({ rotate: [-173, 41, 0] })
  const projection = service.getD3Projection('conic-conformal', { type: 'Feature', properties: {}, geometry: NEW_ZEALAND }, WIDTH, HEIGHT)!

  expect(lengthRatio(projection, [170, -43])).toBeCloseTo(1, 4)
  expect(lengthRatio(projection, [170, -39])).toBeCloseTo(1, 4)
})
