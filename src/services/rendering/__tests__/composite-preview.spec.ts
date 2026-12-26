import type { CompositeProjectionConfig, GeoBounds } from '@atlas-composer/specification'
import { describe, expect, it } from 'vitest'
import { readAtlasContours, readCompositeSources, withEmptyFrame } from '@/__tests__/test-utils'
import { renderCompositePreview } from '@/services/rendering/composite-preview'

function presetConfig(presetId: string): CompositeProjectionConfig {
  return readCompositeSources().find(source => source.presetId === presetId)!.config
}

describe('renderCompositePreview', () => {
  it('merges shared frames, drops an empty frame, and formats localized titles and subtitles on france-inhabited-equal', () => {
    const config = withEmptyFrame(presetConfig('france-inhabited-equal'))
    const territories = readAtlasContours('france')
    const labels = new Map<string, string>([
      ['FR-MET', 'France métropolitaine'],
      ['FR-MF', 'Saint-Martin'],
      ['FR-BL', 'Saint-Barthélemy'],
    ])
    const projectionLabels = new Map<string, string>([
      ['conic-conformal', 'Conique conforme'],
      ['mercator', 'Mercator'],
    ])

    const scene = renderCompositePreview(config, territories, labels, projectionLabels)

    expect(scene.width).toBe(config.canvasDimensions.width)
    expect(scene.height).toBe(config.canvasDimensions.height)
    expect(scene.frames.flatMap(frame => frame.codes)).not.toContain('FR-TF')
    const shared = scene.frames.find(frame => frame.codes.includes('FR-MF'))
    expect(shared?.codes).toEqual(['FR-MF', 'FR-BL'])
    expect(shared?.title).toBe('Saint-Martin / Saint-Barthélemy')
    expect(shared?.subtitle).toMatch(/^Mercator · ×/)
    expect(scene.frames[0]?.codes).toEqual(['FR-MET'])
    expect(scene.frames[0]?.subtitle).toBe('Conique conforme · ×1')
    expect(scene.frames[0]?.contoursPath.length).toBeGreaterThan(0)
    expect(scene.frames[0]?.graticulePath.length).toBeGreaterThan(0)
  })

  it('clamps frames to canvas bounds on Portugal and draws zone ZZ-1 contours on Europe', () => {
    const portugal = presetConfig('portugal-adjusted')
    const portugalScene = renderCompositePreview(portugal, readAtlasContours('portugal'), new Map(), new Map())
    for (const frame of portugalScene.frames) {
      expect(frame.x).toBeGreaterThanOrEqual(0)
      expect(frame.y).toBeGreaterThanOrEqual(0)
      expect(frame.x + frame.width).toBeLessThanOrEqual(portugal.canvasDimensions.width)
      expect(frame.y + frame.height).toBeLessThanOrEqual(portugal.canvasDimensions.height)
    }

    const europe = presetConfig('europe-adjusted-west')
    const europeScene = renderCompositePreview(europe, readAtlasContours('europe'), new Map([['ZZ-1', 'Europe']]), new Map())
    const zoneFrame = europeScene.frames.find(frame => frame.codes.includes('ZZ-1'))
    expect(zoneFrame?.title).toBe('Europe')
    expect(zoneFrame?.contoursPath.length).toBeGreaterThan(0)
    // Top-left of ZZ-1 is covered by the Azores inset, so its label moves to a clear corner
    expect(zoneFrame?.labelAnchor).toBe('end')
  })

  it.each(['portugal-adjusted', 'ecuador-equal', 'usa-adjusted'])('draws nothing outside the canvas of %s, whose frames exceed it', (presetId) => {
    const config = presetConfig(presetId)
    const { width, height } = config.canvasDimensions
    const scene = renderCompositePreview(config, readAtlasContours(presetId.split('-')[0]!), new Map(), new Map())
    const points = scene.frames.flatMap(({ graticulePath, contoursPath }) => [...`${graticulePath}${contoursPath}`.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)])
      .map(([, x, y]) => [Number(x), Number(y)] as const)

    expect(points.length).toBeGreaterThan(0)
    expect(points.filter(([x, y]) => x < 0 || y < 0 || x > width || y > height)).toEqual([])
  })

  it('draws a territory in the frame of a zone and in the inset that enlarges a part of it', () => {
    const europe = presetConfig('europe-adjusted-west')
    const [zone] = europe.territories.filter(({ code }) => code === 'ZZ-1')
    const inset = { ...zone!, code: 'ZZ-2', bounds: [[-5, 47], [0, 49]] as GeoBounds, layout: { ...zone!.layout, pixelClipExtent: [-100, 0, 0, 100] as [number, number, number, number] } }
    const france = readAtlasContours('europe').features.filter(({ properties }) => properties.code === 'FR')
    const scene = renderCompositePreview({ ...europe, territories: [zone!, inset] }, { type: 'FeatureCollection', features: france }, new Map(), new Map())

    expect(scene.frames.map(({ codes, contoursPath }) => [codes, contoursPath !== ''])).toEqual([[['ZZ-1'], true], [['ZZ-2'], true]])
  })

  it('draws the territories claimed by several states apart from the others', () => {
    const scene = renderCompositePreview(presetConfig('japan-claimed-adjusted'), readAtlasContours('japan', '10m'), new Map(), new Map())
    const drawn = Object.fromEntries(scene.frames.map(({ codes, contoursPath, claimedPath }) => [codes.join(' '), [contoursPath !== '', claimedPath !== '']]))

    expect(drawn).toEqual({ 'JP-DOK': [false, true], 'JP-MAIN JP-01 JP-KUR': [true, true], 'JP-SEN': [false, true], 'JP-RYU': [true, false], 'JP-OGA': [true, false] })
  })

  it('draws the 180 meridian inside Fiji main frame and leaves non-crossing frames empty', () => {
    const fiji = presetConfig('fiji-adjusted')
    const scene = renderCompositePreview(fiji, readAtlasContours('fiji'), new Map(), new Map())
    const main = scene.frames.find(frame => frame.codes.includes('FJ-MAIN'))
    const rotuma = scene.frames.find(frame => frame.codes.includes('FJ-R'))

    expect(main?.antimeridianPath.length).toBeGreaterThan(0)
    expect(rotuma?.antimeridianPath).toBe('')
  })
})
