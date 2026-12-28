import type { Ref } from 'vue'
import type { AtlasFrame, AtlasViewId, Placement } from '@/core/atlas-views'
import type { LabelRequest, LabelText, PlacedLabel } from '@/core/atlas-views/labels'
import type { TerritoryMeasure } from '@/core/measures'
import type { CanvasRect, CanvasSize } from '@/core/positioning'
import type { PresetPreviewSource } from '@/stores/examples'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAtlasFacts } from '@/composables/useAtlasFacts'
import { useTextWidth } from '@/composables/useTextWidth'
import { useWorldCountries } from '@/composables/useWorldCountries'
import { isMapNamed, isNarrow, mapPlacement, placeRect, sameScalePlacements, sharedInsetScale, unionOf } from '@/core/atlas-views'
import { frameLabelSpots, labelSize, markLabelSpots, placeLabels, shapeLabelSpots, splitName } from '@/core/atlas-views/labels'
import { atlasFrames, trueMap } from '@/services/rendering/atlas-views'
import { measureTerritories } from '@/services/rendering/territory-measures'

// What a view lets the reader point at, with its name when the view has room for it
export interface AtlasTarget {
  code: string
  name: string
  rect: CanvasRect
  label: PlacedLabel | null
}

interface Draft extends LabelText {
  code: string
  rect: CanvasRect
  spots: (size: CanvasSize) => LabelRequest['spots']
}

const ARCHIPELAGO_LABEL_WIDTH = 90
const MARK_SIZE = 6
// Beyond, the ways to the territories would hide the map: only the one to the chosen territory shows
const MOST_WAYS = 16

const heightOf = ({ top, bottom }: CanvasRect) => bottom - top
const widthOf = ({ left, right }: CanvasRect) => right - left

// The map of an atlas in its three views, on a stage of a given size
export function useAtlasViews(source: Ref<PresetPreviewSource>, stage: Ref<CanvasSize>, nameOf: (code: string) => string) {
  const { t } = useI18n()
  const textWidth = useTextWidth()
  const { world, error: worldError, load: loadWorld } = useWorldCountries()

  const measures = computed(() => measureTerritories(source.value.config, source.value.territories))
  const territories = computed(() => new Map(measures.value.territories.map(territory => [territory.code, territory])))
  const frames = computed(() => atlasFrames(source.value.config, source.value.territories, measures.value))
  const { reference, scaleText, areaText, distanceText, factsOf, summaryOf } = useAtlasFacts(measures, frames, nameOf)

  const map = computed(() => trueMap(source.value.territories, measures.value, stage.value))
  const land = computed(() => world.value ? map.value.pathOf(world.value) : '')

  const sizeOf = (text: LabelText) => labelSize(text, textWidth)

  const isArchipelagoOf = (frame: AtlasFrame, scale: number) => frame.ground !== null && widthOf(frame.content) * scale > ARCHIPELAGO_LABEL_WIDTH

  const placements = computed((): Record<AtlasViewId, Map<string, Placement>> => {
    const onMap = mapPlacement(frames.value, stage.value)
    const unit = reference.value.frames[0]!.pixelsPerKm
    return {
      map: new Map(frames.value.map(({ key }) => [key, onMap])),
      scale: sameScalePlacements(frames.value, stage.value, (frame) => {
        if (frame.isCrowded) {
          return { width: 0, height: 0 }
        }
        const texts = frame.territories.map(({ code }) => sizeOf({ lines: [nameOf(code)], detail: isNarrow(stage.value) ? '' : 'km²' }))
        const isNamedInside = frame.isReference || isArchipelagoOf(frame, onMap.scale / frame.scale)
        return { width: Math.max(...texts.map(({ width }) => width)) + 8, height: isNamedInside ? 0 : texts[0]!.height + 6 }
      }),
      place: new Map(frames.value.map(({ key, scale, center, place }) => {
        const [x, y] = map.value.project(place)
        const size = map.value.pixelsPerKm / (scale * unit)
        return [key, { scale: size, x: x - center[0] * size, y: y - center[1] * size, opacity: 0 }]
      })),
    }
  })

  function targetsOf(drafts: readonly Draft[], obstacles: readonly { code: string, rect: CanvasRect }[]): AtlasTarget[] {
    const labels = placeLabels(drafts.map(({ code, lines, detail, isSmall, spots }) => {
      const size = sizeOf({ lines, detail, isSmall })
      return { code, lines, detail, isSmall, size, spots: spots(size) }
    }), obstacles, stage.value)
    return drafts.map(({ code, rect }, index) => ({ code, name: nameOf(code), rect, label: labels[index]! }))
  }

  function mapTargets(): AtlasTarget[] {
    const placed = frames.value.map(frame => ({ frame, code: frame.leadCode, rect: placeRect(frame.rect, placements.value.map.get(frame.key)!) }))
    const whole = unionOf(placed.map(({ rect }) => rect))
    const crowdedMap = placed.find(({ frame }) => frame.isCrowded)?.rect ?? null
    const insets = placed.filter(({ frame }) => !frame.isReference && !frame.isCrowded)
    const isUniform = sharedInsetScale(frames.value) !== null
    const named = new Set<AtlasFrame>()

    const drafts = [...insets, ...placed.filter(({ frame }) => frame.isReference && !frame.isCrowded)].flatMap(({ frame, code, rect }): Draft[] => {
      if (named.has(frame)) {
        return []
      }
      // Two insets side by side at the same scale share a label
      const twin = !isUniform && !frame.isReference && insets.find(other => other.frame !== frame && !named.has(other.frame)
        && Math.abs(other.frame.scale / frame.scale - 1) < 0.02
        && Math.abs(other.rect.top - rect.top) < 2
        && (Math.abs(other.rect.left - rect.right) < 6 || Math.abs(other.rect.right - rect.left) < 6))
      const pair = [{ frame, code, rect }, ...twin ? [twin] : []].sort((a, b) => a.rect.left - b.rect.left)
      pair.forEach(item => named.add(item.frame))
      const box = unionOf(pair.map(item => item.rect))
      const names = pair.map(item => [...new Set(item.frame.territories.map(territory => nameOf(territory.code)))].join(', '))
      const isWide = isUniform && textWidth(names[0]!, 'small') > widthOf(rect) - 4
      return [{
        code,
        rect,
        lines: twin && names[0] !== names[1] ? [`${names[0]},`, names[1]!] : isWide ? splitName(names[0]!) : [names[0]!],
        detail: frame.isReference || isUniform ? '' : scaleText(frame.scale),
        isSmall: isUniform,
        spots: size => isMapNamed(frames.value, stage.value) ? frameLabelSpots(frame, box, size, whole, { crowdedMap, isUniform }) : [],
      }]
    })
    // An inset named with its neighbor keeps a target of its own
    const others = insets.filter(({ frame, code }) => named.has(frame) && !drafts.some(draft => draft.code === code))
    return [
      ...targetsOf(drafts, insets.map(({ code, rect }) => ({ code, rect }))),
      ...others.map(({ code, rect }) => ({ code, name: nameOf(code), rect, label: null })),
    ]
  }

  // A crowded frame names its reference and the territories that an inset enlarges
  const enlargedCodes = computed(() => new Set(frames.value.flatMap(({ enlarges, leadCode }) => enlarges ? [leadCode] : [])))
  const isNamed = (code: string) => enlargedCodes.value.has(code) || code === reference.value.code

  function scaleTargets(): AtlasTarget[] {
    const whole = frames.value.filter(({ enlarges }) => !enlarges)
    const drafts = whole.flatMap(frame => frame.territories
      .filter(({ code }) => !frame.isCrowded || isNamed(code))
      .map(({ code, rect: onCanvas }): Draft => {
        const placement = placements.value.scale.get(frame.key)!
        const rect = placeRect(onCanvas, placement)
        const isLarge = code === reference.value.code || (frame.territories.length > 1 && heightOf(rect) > 90 && widthOf(rect) > 120)
        const kind = isLarge ? 'large' : isArchipelagoOf(frame, placement.scale) ? 'archipelago' : 'plain'
        return { code, rect, lines: [nameOf(code)], detail: isNarrow(stage.value) ? '' : areaText(territories.value.get(code)!), spots: size => shapeLabelSpots(rect, size, kind) }
      }))
    const obstacles = whole.filter(({ isCrowded, isReference }) => !isCrowded && !isReference)
      .map(frame => ({ code: frame.leadCode, rect: placeRect(frame.content, placements.value.scale.get(frame.key)!) }))
    return targetsOf(drafts, obstacles)
  }

  const describePresence = ({ frames: shownIn }: TerritoryMeasure, distance: string) => shownIn.length > 0 ? distance : t('atlasPage.facts.distanceMissing', { distance })

  function placeTargets(): AtlasTarget[] {
    const crowd = new Set(frames.value.filter(({ isCrowded }) => isCrowded).flatMap(frame => frame.territories.map(({ code }) => code)))
    const named = measures.value.territories
      .filter(({ code }) => !crowd.has(code) || isNamed(code))
      .sort((a, b) => Number(b === reference.value) - Number(a === reference.value))
    const drafts = named.map((territory): Draft => {
      const mark = map.value.project(territory.centroid)
      const rect = { left: mark[0] - MARK_SIZE, top: mark[1] - MARK_SIZE, right: mark[0] + MARK_SIZE, bottom: mark[1] + MARK_SIZE }
      const distance = territory === reference.value ? '' : distanceText(territory)
      return { code: territory.code, rect, lines: [nameOf(territory.code)], detail: distance && describePresence(territory, distance), spots: size => markLabelSpots(mark, size, stage.value) }
    })
    return targetsOf(drafts, drafts)
  }

  const targets = { map: computed(mapTargets), scale: computed(scaleTargets), place: computed(placeTargets) }
  const showsWays = computed(() => targets.place.value.length <= MOST_WAYS)

  return { frames, territories, reference, placements, targets, map, land, showsWays, factsOf, summaryOf, worldError, loadWorld }
}
