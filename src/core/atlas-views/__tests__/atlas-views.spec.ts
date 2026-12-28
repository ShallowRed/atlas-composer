import type { LabelRequest } from '../labels'
import { expect, it } from 'vitest'
import { nearestTarget } from '../index'
import { placeLabels } from '../labels'

const STAGE = { width: 400, height: 300 }

function request(code: string, ...corners: [number, number][]): LabelRequest {
  return { code, lines: [code], detail: '', size: { width: 60, height: 20 }, spots: corners.map(([x, y]) => ({ x, y, anchor: 'start' })) }
}

it('puts a label at its first free spot of the stage, and leaves it out without one', () => {
  const place = (requests: LabelRequest[], obstacles: Parameters<typeof placeLabels>[1] = []) =>
    placeLabels(requests, obstacles, STAGE).map(label => label && [label.x, label.y])

  // The second spot of B is clear of A, the first of C leaves the stage
  expect(place([request('A', [100, 100]), request('B', [120, 110], [120, 140]), request('C', [380, 10], [300, 10])]))
    .toEqual([[100, 100], [120, 140], [300, 10]])
  expect(place([request('A', [100, 100]), request('B', [120, 110])])).toEqual([[100, 100], null])

  // A label can cover its own territory, not another one
  const land = { code: 'A', rect: { left: 90, top: 90, right: 200, bottom: 200 } }
  expect(place([request('A', [100, 100])], [land])).toEqual([[100, 100]])
  expect(place([request('B', [100, 100])], [land])).toEqual([null])
})

it('finds the closest target within reach of a finger', () => {
  const targets = [
    { code: 'left', rect: { left: 0, top: 0, right: 10, bottom: 10 } },
    { code: 'right', rect: { left: 30, top: 0, right: 40, bottom: 10 } },
  ]
  expect(nearestTarget(targets, [18, 5])?.code).toBe('left')
  expect(nearestTarget(targets, [22, 5])?.code).toBe('right')
  expect(nearestTarget(targets, [5, 40])).toBeUndefined()
})
