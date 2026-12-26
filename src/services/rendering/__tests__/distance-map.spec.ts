import type { TerritoryMeasure } from '@/core/measures'
import type { DistancePlace } from '@/services/rendering/distance-map'
import { geoDistance } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { EARTH_RADIUS_KM } from '@/core/measures'
import { initialBearing } from '@/core/measures/directions'
import { distanceMapReachKm, placeTerritories, renderDistanceMap } from '@/services/rendering/distance-map'

type Point = [number, number]

const SIDE = 600
const world: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const paris = { code: 'PARIS', centroid: [2.35, 48.86] as Point, text: 'Paris' }
const cayenne = { code: 'CAYENNE', centroid: [-52.33, 4.92] as Point, text: 'Cayenne' }
const nearCayenne = { code: 'NEAR', centroid: [-52, 5] as Point, text: 'Near Cayenne' }
const noumea = { code: 'NOUMEA', centroid: [166.46, -22.27] as Point, text: 'Nouméa' }

function measureAt(centroid: Point, isDrawn = true): TerritoryMeasure {
  return { code: 'T', codes: ['T'], areaKm2: 1, centroid, shownShare: isDrawn ? 1 : 0, frames: isDrawn ? [{ code: 'T', pixelsPerKm: 1, anchor: [0, 0] }] : [] }
}

function draw(territories: typeof paris[]) {
  const [center, ...others] = territories
  const map = renderDistanceMap(world, center!.centroid, distanceMapReachKm(measureAt(center!.centroid), others.map(({ centroid }) => measureAt(centroid))), SIDE)
  return { map, places: placeTerritories(map, territories) }
}

function boxOf({ text, labelX, labelY, labelAnchor }: DistancePlace) {
  const width = text.length * 6
  const left = labelAnchor === 'start' ? labelX : labelX - width
  return { left, right: left + width, top: labelY - 9, bottom: labelY }
}

function countOverlaps(places: DistancePlace[]) {
  const boxes = places.filter(({ isCrowded }) => !isCrowded).map(boxOf)
  return boxes.flatMap((a, index) => boxes.slice(index + 1).filter(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)).length
}

describe('distance map', () => {
  it('puts each territory at its own distance and direction from the center, even beside another', () => {
    const { map: { rings: [ring] }, places } = draw([paris, cayenne, nearCayenne, noumea])

    for (const { code, centroid } of [cayenne, nearCayenne, noumea]) {
      const { x, y } = places.find(place => place.code === code)!
      const [dx, dy] = [x - SIDE / 2, y - SIDE / 2]
      const bearing = initialBearing(paris.centroid, centroid) * Math.PI / 180
      expect(Math.hypot(dx, dy) / ring!.radius * ring!.km, code).toBeCloseTo(geoDistance(paris.centroid, centroid) * EARTH_RADIUS_KM, 0)
      expect(dx / Math.hypot(dx, dy), code).toBeCloseTo(Math.sin(bearing), 6)
      expect(-dy / Math.hypot(dx, dy), code).toBeCloseTo(Math.cos(bearing), 6)
    }
  })

  it('covers the whole Earth past a quarter turn, and stops past the farthest territory otherwise', () => {
    const alongEquator = (degrees: number) => distanceMapReachKm(measureAt([0, 0]), [measureAt([10, 0]), measureAt([degrees, 0])])

    expect(alongEquator(89)).toBeCloseTo(89 * Math.PI / 180 * EARTH_RADIUS_KM * 1.15)
    expect(alongEquator(91)).toBeCloseTo(Math.PI * EARTH_RADIUS_KM)
  })

  it('stops past the territories that the map of the atlas draws, and leaves out one missing from it farther away', () => {
    const reachKm = distanceMapReachKm(measureAt([0, 0]), [measureAt([10, 0]), measureAt([60, 0], false)])
    const map = renderDistanceMap(world, [0, 0], reachKm, SIDE)

    expect(reachKm).toBeCloseTo(10 * Math.PI / 180 * EARTH_RADIUS_KM * 1.15)
    expect(placeTerritories(map, [
      { code: 'DRAWN', centroid: [10, 0], text: 'Drawn' },
      { code: 'MISSING', centroid: [60, 0], text: 'Missing' },
    ]).map(({ code }) => code)).toEqual(['DRAWN'])
  })

  it('writes the names of near territories one under the other in the order of their points, and no name over another', () => {
    const { places } = draw([paris, cayenne, nearCayenne, noumea])
    const [first, second] = places.filter(({ code }) => [cayenne.code, nearCayenne.code].includes(code)).sort((a, b) => a.y - b.y)

    expect(second!.labelY - first!.labelY).toBe(14)
    expect(places.some(({ isCrowded }) => isCrowded)).toBe(false)
    expect(countOverlaps(places)).toBe(0)
  })

  it('leaves out the names that have no free place', () => {
    const crowd = Array.from({ length: 80 }, (_, index) => ({ code: `P${index}`, centroid: [(index % 10) * 8 - 36, Math.floor(index / 10) * 8 - 28] as Point, text: `Territory ${index}` }))
    const { places } = draw([paris, noumea, ...crowd])

    expect(places).toHaveLength(82)
    expect(places.some(({ isCrowded }) => isCrowded)).toBe(true)
    expect(places.some(({ isCrowded }) => !isCrowded)).toBe(true)
    expect(countOverlaps(places)).toBe(0)
  })

  it('leaves out a name that would be nearer to the point of another territory', () => {
    const onCanvas = { side: SIDE, radius: SIDE / 2, rings: [], project: (place: Point) => place }
    const territories = [
      { code: 'CENTER', centroid: [300, 300] as Point, text: 'Center' },
      { code: 'BETWEEN', centroid: [400, 200] as Point, text: 'Between' },
      { code: 'LEFT', centroid: [378, 200] as Point, text: 'Left' },
      { code: 'RIGHT', centroid: [422, 200] as Point, text: 'Right' },
    ]

    expect(placeTerritories(onCanvas, territories).filter(({ isCrowded }) => isCrowded).map(({ code }) => code)).toEqual(['BETWEEN'])
  })

  it('keeps inside the map the name of a territory near its edge, which shows when it is chosen', () => {
    const onPhone = { side: 293, radius: 147, rings: [], project: (place: Point) => place }
    const center = { code: 'CENTER', centroid: [146, 146] as Point, text: 'Center' }
    const nameAt = (centroid: Point, text: string) => boxOf(placeTerritories(onPhone, [center, { code: 'EDGE', centroid, text }])[1]!)

    const boxes = [
      nameAt([250, 180], 'Prince Edward Islands'),
      nameAt([200, 280], 'Southern Kurils / Northern Territories'),
      nameAt([90, 200], 'Southern Kurils / Northern Territories'),
      nameAt([150, 6], 'Southern Kurils / Northern Territories'),
    ]
    for (const { left, right, top, bottom } of boxes) {
      expect(left).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(293)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(bottom).toBeLessThanOrEqual(293)
    }
  })
})
