import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { GeometryCollection, GeometryObject, Topology } from 'topojson-specification'
import type { ExampleDefinition, ExampleMap, TerritoryContours } from '@/core/examples'
import { geoPath } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import { computeScaleRatios } from '@/core/examples'
import { assignContoursToFrames, groupSharedFrames } from '@/core/frames'
import { presetFrames, projectionLoader, unclippedPresetProjections } from '@/services/rendering/preset-frames'

// Properties that scripts/prepare-examples.ts writes on each entity
type EntityProperties = Record<string, unknown> & { name?: string, group?: string }

function groupOf(entity: GeometryObject): string | undefined {
  return (entity.properties as EntityProperties | undefined)?.group
}

// The examples draw the composite of a preset through the published loader, as a reuser of the preset does
export function renderExampleMap(
  config: CompositeProjectionConfig,
  topology: Topology,
  example: ExampleDefinition,
  territories?: TerritoryContours,
): ExampleMap {
  const { width, height } = config.canvasDimensions
  const path = geoPath(projectionLoader().load(config, { width, height }))

  const entities = topology.objects.entities as GeometryCollection<EntityProperties>
  const entityFeatures = feature(topology, entities).features
  const features = entityFeatures.flatMap((entity) => {
    const d = path(entity)
    const value = entity.properties?.[example.valueProperty]
    return d ? [{ path: d, name: String(entity.properties?.name ?? ''), value: typeof value === 'number' ? value : null }] : []
  })

  // A mesh draws each border shared by two entities once
  const border = (filter: (a: GeometryObject, b: GeometryObject) => boolean) => path(mesh(topology, entities, filter)) ?? ''
  const borders = {
    inner: border((a, b) => a !== b && groupOf(a) === groupOf(b)),
    group: border((a, b) => groupOf(a) !== groupOf(b)),
    outline: border((a, b) => a === b),
  }

  const groups = groupSharedFrames(config, presetFrames(config))
  const frames = groups.map(({ codes, extent: [[x0, y0], [x1, y1]] }) => ({
    code: codes[0]!,
    x: x0,
    y: y0,
    width: x1 - x0,
    height: y1 - y0,
  }))

  if (!territories) {
    return { width, height, features, borders, frames }
  }

  const contoursByFrame = new Map<string, TerritoryContours['features']>()
  for (const { feature: contour, frameCode } of assignContoursToFrames(territories.features, config)) {
    const bucket = contoursByFrame.get(frameCode)
    if (bucket) {
      bucket.push(contour)
    }
    else {
      contoursByFrame.set(frameCode, [contour])
    }
  }

  const neutralTerritories: Array<{ code: string, path: string }> = []
  for (const group of groups) {
    const subPath = geoPath(group.projection)
    if (entityFeatures.some(entity => Boolean(subPath(entity)))) {
      continue
    }
    for (const code of group.codes) {
      for (const contour of contoursByFrame.get(code) ?? []) {
        const d = subPath(contour)
        if (d) {
          neutralTerritories.push({ code: contour.properties.code, path: d })
        }
      }
    }
  }

  const scaleRatios = example.scaleRatioReferenceCode
    ? computeScaleRatios(unclippedPresetProjections(config), territories, example.scaleRatioReferenceCode)
    : undefined

  return {
    width,
    height,
    features,
    neutralTerritories,
    ...(scaleRatios ? { scaleRatios } : {}),
    borders,
    frames,
  }
}
