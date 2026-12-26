import type { GeoBounds } from '@atlas-composer/specification'
import type { ProposedTerritory } from '@/core/territories/proposal'
import type { TerritoryCode } from '@/types/branded'
import type { CompositionEntry } from '@/types/territory'
import { isZoneCode, zoneNumber } from '@atlas-composer/specification'

export { isZoneCode, zoneNumber }

// Smallest side of a zone, in degrees, under which a drag counts as a click
const MIN_ZONE_SPAN = 0.2

// The bounds of the main map, which receives the places that no inset holds
export const WORLD_BOX: GeoBounds = [[-180, -90], [180, 90]]

// Step of the points along a parallel, in degrees, so that a conic or an azimuthal bends the edges of a zone
const EDGE_STEP = 1

export function zoneCode(number: number): TerritoryCode {
  return `ZZ-${number}` as TerritoryCode
}

// One more than the largest number of the zones of the entries, so that a removed number comes back only when no larger one remains
export function nextZoneCode(entries: readonly Pick<CompositionEntry, 'code'>[]): TerritoryCode {
  return zoneCode(Math.max(0, ...entries.map(({ code }) => zoneNumber(code))) + 1)
}

// Longitudes and latitudes in order, within the globe and rounded to the hundredth of a degree
export function normalizeBox([[x0, y0], [x1, y1]]: GeoBounds): GeoBounds {
  const round = (value: number) => Math.round(value * 100) / 100
  const lat = (value: number) => round(Math.max(-90, Math.min(90, value)))
  const lon = (value: number) => round(Math.max(-180, Math.min(180, value)))
  return [
    [lon(Math.min(x0, x1)), lat(Math.min(y0, y1))],
    [lon(Math.max(x0, x1)), lat(Math.max(y0, y1))],
  ]
}

export function isZoneLargeEnough([[west, south], [east, north]]: GeoBounds): boolean {
  return east - west >= MIN_ZONE_SPAN && north - south >= MIN_ZONE_SPAN
}

export interface CardinalLabels {
  north: string
  south: string
  east: string
  west: string
}

function formatCoordinate(value: number, positive: string, negative: string, numberFormat: Intl.NumberFormat): string {
  const rounded = Math.round(value * 10) / 10
  if (rounded === 0) {
    return `${numberFormat.format(0)}°`
  }
  const direction = rounded > 0 ? positive : negative
  return `${numberFormat.format(Math.abs(rounded))}° ${direction}`
}

export function formatGeoBounds([[west, south], [east, north]]: GeoBounds, locale: string, cardinals: CardinalLabels): string {
  const numberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, useGrouping: false })
  const westText = formatCoordinate(west, cardinals.east, cardinals.west, numberFormat)
  const eastText = formatCoordinate(east, cardinals.east, cardinals.west, numberFormat)
  const southText = formatCoordinate(south, cardinals.north, cardinals.south, numberFormat)
  const northText = formatCoordinate(north, cardinals.north, cardinals.south, numberFormat)
  return `${westText} – ${eastText} · ${southText} – ${northText}`
}

// The box as a polygon of d3, whose exterior ring turns clockwise, with points along the parallels
export function boxPolygon([[west, south], [east, north]]: GeoBounds): GeoJSON.Polygon {
  const steps = Math.max(1, Math.ceil((east - west) / EDGE_STEP))
  const along = (lat: number, from: number, to: number) =>
    Array.from({ length: steps + 1 }, (_, index): [number, number] => [from + (to - from) * index / steps, lat])
  return {
    type: 'Polygon',
    coordinates: [[...along(north, west, east), ...along(south, east, west), [west, north]]],
  }
}

// The edge of the box as one closed line, with points along the parallels: a box across the antimeridian goes on past 180 degrees.
// Cut at the edge of a frame, a line gets no segment along this edge, as a polygon would
export function boxOutline([[west, south], [east, north]]: GeoBounds): GeoJSON.LineString {
  const [coordinates] = boxPolygon([[west, south], [east < west ? east + 360 : east, north]]).coordinates
  return { type: 'LineString', coordinates: coordinates! }
}

// The boxes of a drawing of the world from -180 to 180 degrees: a box across the antimeridian, whose west is east of its east, gives two
export function boxRects([[west, south], [east, north]]: GeoBounds): GeoBounds[] {
  return west <= east
    ? [[[west, south], [east, north]]]
    : [[[west, south], [180, north]], [[-180, south], [east, north]]]
}

export function coversWorld(bounds: GeoBounds | undefined): boolean {
  return bounds !== undefined && bounds.flat().every((value, index) => value === WORLD_BOX.flat()[index])
}

type ZoneBoxes = Pick<CompositionEntry, 'bounds' | 'traced'>

// The box that the person traced
export function zoneBox({ bounds, traced }: ZoneBoxes): GeoBounds | undefined {
  return traced ?? bounds
}

function containsBox(outer: GeoBounds, inner: GeoBounds): boolean {
  return boxRects(inner).every(([[west, south], [east, north]]) =>
    boxRects(outer).some(([[outerWest, outerSouth], [outerEast, outerNorth]]) =>
      outerWest <= west && outerSouth <= south && east <= outerEast && north <= outerNorth))
}

// The first entry whose bounds hold a place receives it: a zone comes before a zone that contains it.
// A zone that contains the box traced for the main map locates it on a wider map, and comes after it
export function zonePrecedes(zone: ZoneBoxes, other: ZoneBoxes): boolean {
  const box = zoneBox(zone)
  if (!box || !other.bounds || !containsBox(other.bounds, box)) {
    return false
  }
  return !(zone.bounds && other.traced && containsBox(zone.bounds, other.traced))
}

type BoundedEntry = Pick<CompositionEntry, 'code' | 'bounds'>

// A zone enlarges a part of the map of an entry whose bounds contain it, a territory or a larger zone
export function isInsetOf(zone: BoundedEntry, host: BoundedEntry): boolean {
  return isZoneCode(zone.code) && zone.bounds !== undefined && host.bounds !== undefined
    && containsBox(host.bounds, zone.bounds) && !containsBox(zone.bounds, host.bounds)
}

// The part of a traced box that an inset can enlarge on a map: inside the bounds of the map and rounded inward to the hundredth of a degree,
// so that these bounds contain it. Null when it is under the size of a zone, or when it covers the whole map
export function clipToBounds([[west, south], [east, north]]: GeoBounds, bounds: GeoBounds): GeoBounds | null {
  const inward = (round: (value: number) => number, value: number) => round(Number((value * 100).toFixed(4))) / 100
  const boxes = boxRects(bounds).flatMap(([[outerWest, outerSouth], [outerEast, outerNorth]]): GeoBounds[] => {
    const box: GeoBounds = [
      [inward(Math.ceil, Math.max(west, outerWest)), inward(Math.ceil, Math.max(south, outerSouth))],
      [inward(Math.floor, Math.min(east, outerEast)), inward(Math.floor, Math.min(north, outerNorth))],
    ]
    return isZoneLargeEnough(box) && !containsBox(box, bounds) ? [box] : []
  })
  return boxes[0] ?? null
}

function overlapsBox(a: GeoBounds, b: GeoBounds): boolean {
  return boxRects(a).some(([[west, south], [east, north]]) =>
    boxRects(b).some(([[otherWest, otherSouth], [otherEast, otherNorth]]) =>
      west < otherEast && otherWest < east && south < otherNorth && otherSouth < north))
}

// The insets that can show a part of a territory: an inset traced on the map of a territory also shows its neighbors
export function insetsShowing<T extends BoundedEntry>(territoryBounds: GeoBounds | undefined, entries: readonly T[]): T[] {
  return territoryBounds === undefined
    ? []
    : entries.filter(zone => entries.some(host => isInsetOf(zone, host)) && overlapsBox(zone.bounds!, territoryBounds))
}

// A frame drawn later covers the previous ones: the zones of the whole world come first, then the other zones, each after the zones that contain it, then the territories, then the insets of a territory.
// The order of the entries, which decides where a place goes, puts a zone before the zones that contain it
export function drawingOrder<T>(items: readonly T[], entryOf: (item: T) => BoundedEntry): T[] {
  const zones = items.filter(item => isZoneCode(entryOf(item).code))
  const territories = items.filter(item => !zones.includes(item))
  const worldZones = zones.filter(zone => coversWorld(entryOf(zone).bounds))
  const insets = zones.filter(zone => territories.some(territory => isInsetOf(entryOf(zone), entryOf(territory))))
  return [
    ...worldZones,
    ...zones.filter(zone => !worldZones.includes(zone) && !insets.includes(zone)).reverse(),
    ...territories,
    ...insets.reverse(),
  ]
}

// A zone as a proposal places it: the polygon of its box, whose projected rectangle becomes its frame. The main map fills its cell with the world around its box
export function proposedZone(entry: CompositionEntry, isMainMap = entry.traced !== undefined): ProposedTerritory {
  const { code, name } = entry
  const box = zoneBox(entry)
  if (!box) {
    throw new Error(`Zone ${code} has no bounds`)
  }
  const [[west, south], [east, north]] = box
  return {
    code,
    name,
    geometry: boxPolygon(box),
    center: [(west + east) / 2, (south + north) / 2],
    band: [south, north],
    ...(isMainMap ? { bounds: WORLD_BOX, traced: box } : { bounds: box, frameFitsShape: true }),
  }
}
