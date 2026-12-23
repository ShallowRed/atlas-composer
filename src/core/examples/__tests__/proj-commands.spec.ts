import type { ProjCommands } from '@/core/examples'
import type { Extent, InvertibleProjection } from '@/core/frames'
import { inExtent } from '@atlas-composer/projection-core'
import { describeComposite } from '@atlas-composer/projection-loader/neutral'
import { geoEquirectangular, geoOrthographic } from 'd3-geo'
import { describe, expect, it } from 'vitest'
import { readCompositeSources } from '@/__tests__/test-utils'
import { buildProjCommands, samplePointInFrame } from '@/core/examples'
import { projectionLoader } from '@/services/rendering/preset-frames'

const REGISTRY_PRESETS = readCompositeSources().filter(source => source.presetId !== undefined)

describe('samplePointInFrame', () => {
  it.each(REGISTRY_PRESETS.map(source => [source.presetId!, source.config] as const))(
    '%s finds a valid in-frame geographic sample point for every described territory',
    (_presetId, config) => {
      const description = describeComposite(config)
      const { width, height } = config.canvasDimensions
      const subProjections = projectionLoader().createSubProjections(config, { scale: config.referenceScale, translate: [width / 2, height / 2] })

      for (const territory of description.territories) {
        const sub = subProjections.get(territory.code)!
        const clipExtent: Extent = [territory.clip[0]!, territory.clip[2]!]
        const sample = samplePointInFrame(sub, clipExtent, territory.bounds)

        expect(sample, `${config.metadata.atlasId}:${territory.code}`).not.toBeNull()
        const [lon, lat] = sample!
        expect(lon).toBeGreaterThanOrEqual(-180)
        expect(lon).toBeLessThanOrEqual(180)
        expect(lat).toBeGreaterThanOrEqual(-90)
        expect(lat).toBeLessThanOrEqual(90)

        const pixel = sub(sample!)
        expect(pixel).not.toBeNull()
        expect(inExtent(clipExtent, pixel!)).toBe(true)
      }
    },
  )

  it('returns the exact bounds midpoint across the antimeridian, including negative wraparound', () => {
    const fiji = REGISTRY_PRESETS.find(source => source.presetId === 'fiji-adjusted')!.config
    const description = describeComposite(fiji)
    const { width, height } = fiji.canvasDimensions
    const sub = projectionLoader().createSubProjections(fiji, { scale: fiji.referenceScale, translate: [width / 2, height / 2] }).get('FJ-MAIN')!
    const main = description.territories.find(territory => territory.code === 'FJ-MAIN')!
    const clipExtent: Extent = [main.clip[0]!, main.clip[2]!]

    const [[minLon, minLat], [maxLon, maxLat]] = main.bounds!
    const expectedLon = (minLon + maxLon + 360) / 2
    const sample = samplePointInFrame(sub, clipExtent, main.bounds)
    expect(sample).toEqual([expectedLon > 180 ? expectedLon - 360 : expectedLon, (minLat + maxLat) / 2])

    const rotated = geoEquirectangular().rotate([-180, 0]).scale(150).translate([200, 150])
    const wrapped = samplePointInFrame(rotated, [[0, 0], [400, 300]], [[179, -18], [-175, -16]])
    expect(wrapped).toEqual([-178, -17])
  })

  it('falls back to inverting the clip center when bounds are omitted or project outside the frame', () => {
    const config = REGISTRY_PRESETS.find(source => source.presetId === 'france-inhabited-adjusted')!.config
    const description = describeComposite(config)
    const { width, height } = config.canvasDimensions
    const subProjections = projectionLoader().createSubProjections(config, { scale: config.referenceScale, translate: [width / 2, height / 2] })

    const polynesia = description.territories.find(territory => territory.code === 'FR-PF')!
    const sub = subProjections.get('FR-PF')!
    const clipExtent: Extent = [polynesia.clip[0]!, polynesia.clip[2]!]

    const withoutBounds = samplePointInFrame(sub, clipExtent)
    const withBounds = samplePointInFrame(sub, clipExtent, polynesia.bounds)

    expect(withoutBounds).not.toBeNull()
    expect(withBounds).toEqual(withoutBounds)
    expect(inExtent(clipExtent, sub(withBounds!)!)).toBe(true)
  })

  it('returns null for an empty frame, an off-globe frame center or a projection without invert', () => {
    const equirectangular = geoEquirectangular().scale(100).translate([480, 250])
    expect(samplePointInFrame(equirectangular, [[480, 250], [480, 250]], [[0, 0], [10, 10]])).toBeNull()

    const orthographic = geoOrthographic().scale(100).translate([100, 100])
    expect(samplePointInFrame(orthographic, [[500, 500], [600, 600]])).toBeNull()

    const forwardOnly: InvertibleProjection = () => null
    expect(samplePointInFrame(forwardOnly, [[0, 0], [100, 100]], [[0, 0], [10, 10]])).toBeNull()
  })
})

describe('buildProjCommands', () => {
  it('formats multi-line pipeline, cct, pyproj and axis-swapped ogr2ogr commands and normalizes negative zero', () => {
    const pipeline = '+proj=pipeline +step +proj=unitconvert +xy_in=deg +xy_out=rad +step +proj=lcc +lon_0=3 +lat_1=44 +lat_2=49 +R=1 +step +proj=affine +s11=2700 +s22=-2700 +xoff=480 +yoff=250'
    const commands: ProjCommands = buildProjCommands(pipeline, [2.213749, 46.227638], 'FR-MET')

    expect(commands.pipeline).toBe([
      '+proj=pipeline',
      '  +step +proj=unitconvert +xy_in=deg +xy_out=rad',
      '  +step +proj=lcc +lon_0=3 +lat_1=44 +lat_2=49 +R=1',
      '  +step +proj=affine +s11=2700 +s22=-2700 +xoff=480 +yoff=250',
    ].join('\n'))
    expect(commands.cct).toBe([
      'echo "2.2137 46.2276 0 0" | cct -d 4 \\',
      '  +proj=pipeline \\',
      '  +step +proj=unitconvert +xy_in=deg +xy_out=rad \\',
      '  +step +proj=lcc +lon_0=3 +lat_1=44 +lat_2=49 +R=1 \\',
      '  +step +proj=affine +s11=2700 +s22=-2700 +xoff=480 +yoff=250',
    ].join('\n'))
    expect(commands.pyproj).toBe([
      'from pyproj import Transformer',
      '',
      'pipeline = (',
      '    "+proj=pipeline "',
      '    "+step +proj=unitconvert +xy_in=deg +xy_out=rad "',
      '    "+step +proj=lcc +lon_0=3 +lat_1=44 +lat_2=49 +R=1 "',
      '    "+step +proj=affine +s11=2700 +s22=-2700 +xoff=480 +yoff=250"',
      ')',
      'x, y = Transformer.from_pipeline(pipeline).transform(2.2137, 46.2276)',
    ].join('\n'))
    expect(commands.ogr2ogr).toBe(
      `ogr2ogr -s_srs EPSG:4326 -ct '+proj=pipeline +step +proj=axisswap +order=2,1 +step +proj=unitconvert +xy_in=deg +xy_out=rad +step +proj=lcc +lon_0=3 +lat_1=44 +lat_2=49 +R=1 +step +proj=affine +s11=2700 +s22=-2700 +xoff=480 +yoff=250 +step +proj=axisswap +order=2,1' fr-met-projected.geojson fr-met.geojson`,
    )

    const zeroCommands = buildProjCommands(pipeline, [-0.00001, -0], 'FR-MET')
    expect(zeroCommands.cct).toContain('echo "0 0 0 0" | cct -d 4')
    expect(zeroCommands.pyproj).toContain('.transform(0, 0)')
  })
})
