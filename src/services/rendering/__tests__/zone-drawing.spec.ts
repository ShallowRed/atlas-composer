import { describe, expect, it } from 'vitest'
import { renderDrawingMap } from '@/services/rendering/zone-drawing'

const WORLD: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

describe('renderDrawingMap', () => {
  const map = renderDrawingMap(WORLD, 960)

  it('draws the world in a plate carrée of half its width in height', () => {
    expect([map.width, map.height]).toEqual([960, 480])
    expect(map.outline).not.toBe('')
  })

  it('gives a box as a rectangle, and inverts a pixel to its longitude and latitude', () => {
    const rect = map.boxRect([[-180, -90], [180, 90]])

    expect(rect.x).toBeCloseTo(0)
    expect(rect.y).toBeCloseTo(0)
    expect(rect.width).toBeCloseTo(960)
    expect(rect.height).toBeCloseTo(480)
    const [lon, lat] = map.invert([480 + 5 * 960 / 360, 240 - 43.5 * 480 / 180])
    expect(lon).toBeCloseTo(5)
    expect(lat).toBeCloseTo(43.5)
  })
})
