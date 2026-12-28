import { describe, expect, it } from 'vitest'
import { distanceKm, presenceOf } from '@/core/measures'

describe('measures', () => {
  it('counts a territory as whole from 99 % of its area, and as left out up to 0.5 %', () => {
    expect([1, 0.99, 0.96, 0.006, 0.005, 0].map(presenceOf)).toEqual(['shown', 'shown', 'partial', 'partial', 'missing', 'missing'])
  })

  it('measures a quarter of the equator', () => {
    expect(distanceKm([0, 0], [90, 0])).toBeCloseTo(10007.6, 0)
  })
})
