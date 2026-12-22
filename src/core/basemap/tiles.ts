import type { Extent, InvertibleProjection, ProjectionFrame } from '@/core/frames'
import { geoCircle } from 'd3-geo'
import { invertOnGlobe } from '@/core/frames'

type Point = [number, number]

const MAX_MERCATOR_LATITUDE = 85.0511287798

// North of the last tiles: the Arctic Ocean
export const NORTH_CAP: GeoJSON.Polygon = geoCircle().center([0, 90]).radius(90 - MAX_MERCATOR_LATITUDE).precision(1)()

const clampLatitude = (latitude: number) => Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, latitude))
const wrapLongitude = (longitude: number) => ((((longitude + 180) % 360) + 360) % 360) - 180

// Position of a point in the Web Mercator tile grid of a zoom, in tiles (the integer parts are the tile)
export function tileOf([longitude, latitude]: Point, zoom: number): Point {
  const n = 2 ** zoom
  const phi = clampLatitude(latitude) * Math.PI / 180
  return [
    (wrapLongitude(longitude) + 180) / 360 * n,
    (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2 * n,
  ]
}

// Position of a point in the Web Mercator square of side 1
function mercator(point: Point): Point {
  return tileOf(point, 0)
}

// The smallest zoom whose tile pixel covers at most one canvas pixel at the corners and the center of the frame, among those on the globe and within the Web Mercator latitudes.
// A map of the world can have a pole at its center, where Web Mercator enlarges the globe: it gets a world of tiles about as wide as the frame at least
export function zoomForFrame({ projection, extent: [[x0, y0], [x1, y1]], isWorld }: Pick<ProjectionFrame, 'projection' | 'extent' | 'isWorld'>, pixelRatio: number, tileSize: number, maxZoom: number): number {
  const step = 1 / pixelRatio
  const samples: Point[] = [[x0, y0], [x1 - step, y0], [x0, y1 - step], [x1 - step, y1 - step], [(x0 + x1) / 2, (y0 + y1) / 2]]
  const lowest = isWorld ? Math.max(0, Math.round(Math.log2((x1 - x0) * pixelRatio / tileSize))) : 0
  let finest = Infinity
  for (const [x, y] of samples) {
    const here = invertOnGlobe(projection, [x, y])
    const right = invertOnGlobe(projection, [x + step, y])
    const below = invertOnGlobe(projection, [x, y + step])
    if (!here || !right || !below || [here, right, below].some(([, latitude]) => Math.abs(latitude) > MAX_MERCATOR_LATITUDE)) {
      continue
    }
    const [mx, my] = mercator(here)
    const [rx, ry] = mercator(right)
    const [bx, by] = mercator(below)
    // Across the antimeridian, a step of one pixel wraps around the square
    const dx = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b))
    finest = Math.min(finest, Math.hypot(dx(rx, mx), ry - my), Math.hypot(dx(bx, mx), by - my))
  }
  if (!Number.isFinite(finest) || finest <= 0) {
    return Math.min(maxZoom, lowest)
  }
  return Math.min(maxZoom, Math.max(lowest, Math.ceil(Math.log2(1 / (tileSize * finest)))))
}

// Spacing of the points of a frame whose tiles cover it: thinner than two pixels, the strip of a tile along the clip of an inset leaves no visible gap
const COVERAGE_STEP = 2

// The tiles of a zoom that the points of the globe in a frame touch, on a grid and along the edges, up to the center of the last pixel of the image: insets drawn inside one projection, the antimeridian and the poles need no other rule.
// The generator visits one column of the grid at each step, so that a caller can go back to the event loop between two steps, and returns the tiles
export function* coverFrame(projection: InvertibleProjection, [[x0, y0], [x1, y1]]: Extent, zoom: number, pixelRatio: number): Generator<void, Point[]> {
  const tiles = new Map<string, Point>()
  const halfPixel = 0.5 / pixelRatio
  const positions = (start: number, end: number) => [start, ...Array.from({ length: Math.ceil((end - start) / COVERAGE_STEP) }, (_, i) => Math.min(end - halfPixel, start + i * COVERAGE_STEP + COVERAGE_STEP / 2)), end - halfPixel]
  const ys = positions(y0, y1)
  for (const x of positions(x0, x1)) {
    for (const y of ys) {
      const inverse = invertOnGlobe(projection, [x, y])
      if (inverse) {
        const [tx, ty] = tileOf(inverse, zoom).map(Math.floor) as Point
        tiles.set(`${tx},${ty}`, [tx, ty])
      }
    }
    yield
  }
  return [...tiles.values()]
}

interface TilePoint {
  x: number
  y: number
}

// Longest segment of a line of a vector tile, as a part of the tile: at zoom 0, an arc of a great circle leaves it by two fifths of a pixel at most
const STRAIGHT_SEGMENT = 1 / 32

// The lines of a vector tile, in the units of its grid, with points along their long segments: they are straight in Web Mercator, and d3 joins two points by an arc of a great circle.
// The margin of the tiles on the antimeridian leaves the world: a polygon as wide as the world would cover itself there
export function straightLines(lines: TilePoint[][], tileX: number, zoom: number, gridSize: number): TilePoint[][] {
  const west = -tileX * gridSize
  const east = west + 2 ** zoom * gridSize
  return lines.map((line) => {
    const points = line.map(({ x, y }) => ({ x: Math.max(west, Math.min(east, x)), y }))
    return points.flatMap((to, index) => {
      const from = points[index - 1] ?? to
      const count = Math.max(1, Math.ceil(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) / (gridSize * STRAIGHT_SEGMENT)))
      return Array.from({ length: count }, (_, i) => {
        const t = (i + 1) / count
        return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }
      })
    })
  })
}

// Tiles of a frame at most: a projection that enlarges its edges without limit, such as the stereographic, would ask for thousands of them
export const MAX_FRAME_TILES = 512

// The tiles that cover a frame at a zoom, replaced by the tiles of the zooms below that contain them until they are few enough
export function limitTiles(tiles: Point[], zoom: number): { tiles: Point[], zoom: number } {
  if (tiles.length <= MAX_FRAME_TILES || zoom === 0) {
    return { tiles, zoom }
  }
  const parents = new Map(tiles.map(([x, y]) => [Math.floor(x / 2), Math.floor(y / 2)] as Point).map(tile => [tile.join(','), tile]))
  return limitTiles([...parents.values()], zoom - 1)
}
