import type { Position, Ring } from '../src'

/** The ends of two segments of the ring that cross or touch, except those along the antimeridian, where d3-geo joins the halves of an island */
export function crossingOf(ring: Ring): Position[] | undefined {
  const side = ([ax, ay]: Position, [bx, by]: Position, [cx, cy]: Position) => Math.sign((bx! - ax!) * (cy! - ay!) - (by! - ay!) * (cx! - ax!))
  const last = ring.length - 2
  const segments = ring.slice(1)
    .map((end, index) => ({ index, a: ring[index]!, b: end }))
    .filter(({ a, b }) => Math.abs(a[0]!) !== 180 || a[0] !== b[0])
  for (const [position, { index, a, b }] of segments.entries()) {
    const crossed = segments.slice(position + 1).find(({ index: other, a: c, b: d }) =>
      other > index + 1 && !(index === 0 && other === last)
      && Math.max(a[0]!, b[0]!) >= Math.min(c[0]!, d[0]!) && Math.max(c[0]!, d[0]!) >= Math.min(a[0]!, b[0]!)
      && Math.max(a[1]!, b[1]!) >= Math.min(c[1]!, d[1]!) && Math.max(c[1]!, d[1]!) >= Math.min(a[1]!, b[1]!)
      && side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0)
    if (crossed) {
      return [a, b, crossed.a, crossed.b]
    }
  }
  return undefined
}
