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
