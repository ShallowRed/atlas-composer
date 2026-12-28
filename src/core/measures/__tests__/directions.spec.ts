import { describe, expect, it } from 'vitest'
import { compassPoint, initialBearing } from '@/core/measures/directions'

describe('directions', () => {
  it('follows the great circle, which leaves Paris for Tokyo toward the north-east', () => {
    expect(compassPoint(initialBearing([0, 0], [10, 0]))).toBe('e')
    expect(compassPoint(initialBearing([0, 0], [0, -10]))).toBe('s')
    expect(initialBearing([2.35, 48.86], [139.69, 35.69])).toBeCloseTo(33.4, 0)
  })
})
