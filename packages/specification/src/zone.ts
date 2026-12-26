import type { GeoBounds } from './types.js'

// ISO 3166-1 leaves ZZ to its users
const ZONE_CODE = /^ZZ-([1-9]\d*)$/

/** Whether an entry is a zone: a frame traced on the world, which shows the territories of the atlas that have no entry of their own */
export function isZoneCode(code: string): boolean {
  return ZONE_CODE.test(code)
}

/** The number of a zone code, 0 for another code */
export function zoneNumber(code: string): number {
  return Number(ZONE_CODE.exec(code)?.[1] ?? 0)
}

/** The boxes of a drawing of the world from -180 to 180 degrees: a box across the antimeridian, whose west is east of its east, gives two */
export function boxRects([[west, south], [east, north]]: GeoBounds): GeoBounds[] {
  return west <= east
    ? [[[west, south], [east, north]]]
    : [[[west, south], [180, north]], [[-180, south], [east, north]]]
}

export function containsBox(outer: GeoBounds, inner: GeoBounds): boolean {
  return boxRects(inner).every(([[west, south], [east, north]]) =>
    boxRects(outer).some(([[outerWest, outerSouth], [outerEast, outerNorth]]) =>
      outerWest <= west && outerSouth <= south && east <= outerEast && north <= outerNorth))
}

function overlapsBox(a: GeoBounds, b: GeoBounds): boolean {
  return boxRects(a).some(([[west, south], [east, north]]) =>
    boxRects(b).some(([[otherWest, otherSouth], [otherEast, otherNorth]]) =>
      west < otherEast && otherWest < east && south < otherNorth && otherSouth < north))
}

interface BoundedEntry {
  code: string
  bounds?: GeoBounds
}

/** Whether a zone enlarges a part of the map of an entry, a territory or a larger zone, whose bounds contain it */
export function isInsetOf(zone: BoundedEntry, host: BoundedEntry): boolean {
  return isZoneCode(zone.code) && zone.bounds !== undefined && host.bounds !== undefined
    && containsBox(host.bounds, zone.bounds) && !containsBox(zone.bounds, host.bounds)
}

/** The insets that can show a part of a territory: an inset traced on the map of a territory also shows its neighbors */
export function insetsShowing<Entry extends BoundedEntry>(territoryBounds: GeoBounds | undefined, entries: readonly Entry[]): Entry[] {
  return territoryBounds === undefined
    ? []
    : entries.filter(zone => entries.some(host => isInsetOf(zone, host)) && overlapsBox(zone.bounds!, territoryBounds))
}
