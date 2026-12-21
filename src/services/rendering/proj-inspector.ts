import type { CompositeProjectionConfig } from '@atlas-composer/specification'
import type { ProjInspection, ProjTerritoryInspection, TerritoryContours } from '@/core/examples'
import type { Extent } from '@/core/frames'
import { describeComposite } from '@atlas-composer/projection-loader/neutral'
import { buildProjCommands, samplePointInFrame } from '@/core/examples'
import { renderCompositePreview } from '@/services/rendering/composite-preview'
import { presetFrames } from '@/services/rendering/preset-frames'

export function renderProjInspection(
  config: CompositeProjectionConfig,
  territories: TerritoryContours,
  labels: ReadonlyMap<string, string>,
  projectionLabels: ReadonlyMap<string, string>,
): ProjInspection {
  const description = describeComposite(config)
  const scene = renderCompositePreview(config, territories, labels, projectionLabels)
  const frameByCode = new Map(presetFrames(config).map(frame => [frame.code, frame]))
  const configByCode = new Map(config.territories.map(territory => [territory.code, territory]))

  const inspected: ProjTerritoryInspection[] = description.territories.map((described) => {
    const clipExtent: Extent = [described.clip[0]!, described.clip[2]!]
    const frame = frameByCode.get(described.code)
    const sample = frame ? samplePointInFrame(frame.projection, clipExtent, described.bounds) : null
    const projected = frame && sample ? frame.projection(sample) : null
    const pixel: [number, number] | null = projected && Number.isFinite(projected[0]) && Number.isFinite(projected[1])
      ? [projected[0], projected[1]]
      : null
    const commands = sample ? buildProjCommands(described.pipeline, sample, described.code) : null
    const projectionId = configByCode.get(described.code)?.projection.id ?? ''

    return {
      code: described.code,
      label: labels.get(described.code) ?? described.code,
      projectionName: projectionLabels.get(projectionId) ?? projectionId,
      clipExtent,
      sample,
      pixel,
      commands,
    }
  })

  return {
    scene,
    territories: inspected,
    unsupported: description.unsupported.map(({ code, reason }) => ({
      code,
      label: labels.get(code) ?? code,
      reason,
    })),
    emptyClipCodes: description.emptyClipCodes.map(code => ({
      code,
      label: labels.get(code) ?? code,
    })),
  }
}
