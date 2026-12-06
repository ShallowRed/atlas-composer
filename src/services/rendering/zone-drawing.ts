import type { GeoBounds } from '@atlas-composer/specification'
import { geoEquirectangular, geoGraticule10, geoPath } from 'd3-geo'

type Point = [number, number]

// The world in a plate carrée, where a box of longitudes and latitudes is a rectangle of the screen
export interface DrawingMap {
  width: number
  height: number
  land: string
  graticule: string
  outline: string
  // The longitude and latitude under a pixel of the map before the zoom
  invert: (point: Point) => Point
  boxRect: (box: GeoBounds) => { x: number, y: number, width: number, height: number }
}

export function renderDrawingMap(world: GeoJSON.FeatureCollection, width: number): DrawingMap {
  const height = width / 2
  const projection = geoEquirectangular().scale(width / (2 * Math.PI)).translate([width / 2, height / 2])
  const path = geoPath(projection)
  return {
    width,
    height,
    land: path(world) ?? '',
    graticule: path(geoGraticule10()) ?? '',
    outline: path({ type: 'Sphere' }) ?? '',
    invert: point => projection.invert!(point) as Point,
    boxRect: ([[west, south], [east, north]]) => {
      const [x0, y0] = projection([west, north]) as Point
      const [x1, y1] = projection([east, south]) as Point
      return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    },
  }
}
