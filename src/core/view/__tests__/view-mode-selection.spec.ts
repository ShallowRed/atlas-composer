/**
 * Tests for ViewModeSelection Value Object
 */

import { describe, expect, it } from 'vitest'
import { isViewMode, isViewPresetMode, ViewModeSelection } from '../view-mode-selection'

describe('viewModeSelection', () => {
  describe('constructor', () => {
    it('should create a valid ViewModeSelection for composite-custom', () => {
      const selection = new ViewModeSelection('composite-custom')
      expect(selection.mode).toBe('composite-custom')
    })

    it('should create a valid ViewModeSelection for all valid modes', () => {
      const modes = ['composite-custom', 'unified'] as const

      modes.forEach((mode) => {
        const selection = new ViewModeSelection(mode)
        expect(selection.mode).toBe(mode)
      })
    })

    it('should throw error for invalid mode', () => {
      expect(() => new ViewModeSelection('invalid' as any))
        .toThrow('Invalid view mode: invalid')
    })
  })

  describe('isViewMode', () => {
    it('accepts each view mode', () => {
      expect(['composite-custom', 'unified'].every(isViewMode)).toBe(true)
    })

    it.each(['split', 'built-in-composite', 'nowhere', 'toString', 1, undefined])('refuses %s', (value) => {
      expect(isViewMode(value)).toBe(false)
    })
  })

  describe('isViewPresetMode', () => {
    it('accepts the unified view, which has presets', () => {
      expect(isViewPresetMode('unified')).toBe(true)
    })

    it.each(['composite-custom', 'nowhere', 'toString', undefined])('refuses %s', (value) => {
      expect(isViewPresetMode(value)).toBe(false)
    })
  })

  describe('isCustomComposite', () => {
    it('should return true only for composite-custom', () => {
      expect(new ViewModeSelection('composite-custom').isCustomComposite()).toBe(true)
      expect(new ViewModeSelection('unified').isCustomComposite()).toBe(false)
    })
  })

  describe('isUnified', () => {
    it('should return true only for unified', () => {
      expect(new ViewModeSelection('unified').isUnified()).toBe(true)
      expect(new ViewModeSelection('composite-custom').isUnified()).toBe(false)
    })
  })
})
