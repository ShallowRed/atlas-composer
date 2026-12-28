import type { Ref } from 'vue'
import type { AtlasFrame, AtlasViewId, DrawnTerritory, Placement } from '@/core/atlas-views'
import type { LabelRequest, LabelText, PlacedLabel } from '@/core/atlas-views/labels'
import type { CanvasRect, CanvasSize } from '@/core/positioning'
import type { PresetPreviewSource } from '@/stores/examples'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTextWidth } from '@/composables/useTextWidth'
import { useWorldCountries } from '@/composables/useWorldCountries'
import { isMapNamed, mapPlacement, placePoint, placeRect, sameScalePlacements, sharedInsetScale, unionOf } from '@/core/atlas-views'
import { frameLabelSpots, labelSize, markLabelSpots, placeLabels, shapeLabelSpots, splitName } from '@/core/atlas-views/labels'
import { presenceOf } from '@/core/measures'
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

const heightOf = ({ top, bottom }: CanvasRect) => bottom - top
const widthOf = ({ left, right }: CanvasRect) => right - left
const isRoomy = ({ rect, fill }: Pick<DrawnTerritory, 'rect' | 'fill'>, scale: number) => fill > 0.2 && heightOf(rect) * scale > 90 && widthOf(rect) * scale > 120

// The map of an atlas in its three views, on a stage of a given size
export function useAtlasViews(source: Ref<PresetPreviewSource>, stage: Ref<CanvasSize>, nameOf: (code: string) => string) {
  const { t } = useI18n()
  const textWidth = useTextWidth()
  const { world, error: worldError, load: loadWorld } = useWorldCountries()

  const measures = computed(() => measureTerritories(source.value.config, source.value.territories))
  const territories = computed(() => new Map(measures.value.territories.map(territory => [territory.code, territory])))
  const frames = computed(() => atlasFrames(source.value.config, source.value.territories, measures.value))
  const presenceText = (code: string) => {
    const { frames: shownIn, shownShare } = territories.value.get(code)!
    const presence = shownIn.length === 0 ? 'missing' : presenceOf(shownShare)
    return presence === 'shown' ? '' : t(`atlasPage.presence.${presence}`)
  }

  const map = computed(() => trueMap(source.value.territories, measures.value, stage.value))
  const land = computed(() => world.value ? map.value.pathOf(world.value) : '')

  const sizeOf = (text: LabelText) => labelSize(text, textWidth)

  const isArchipelagoOf = (frame: AtlasFrame, scale: number) => frame.ground !== null && widthOf(frame.content) * scale > ARCHIPELAGO_LABEL_WIDTH

  // Room for a name inside the shape
  const isLarge = ({ territories: drawn }: AtlasFrame, scale: number) => drawn.length === 1 && isRoomy(drawn[0]!, scale)

  const placements = computed((): Record<AtlasViewId, Map<string, Placement>> => {
    const onMap = mapPlacement(frames.value, stage.value)
    return {
      map: new Map(frames.value.map(({ key }) => [key, onMap])),
      scale: sameScalePlacements(frames.value, stage.value, (frame, scale) => {
        if (frame.isCrowded) {
          return { width: 0, height: 0 }
        }
        const texts = frame.territories.map(({ code }) => sizeOf({ lines: [nameOf(code)], detail: presenceText(code) }))
        const isNamedInside = isLarge(frame, scale) || isArchipelagoOf(frame, scale)
        return { width: Math.max(...texts.map(({ width }) => width)) + 8, height: isNamedInside ? 0 : texts[0]!.height + 6 }
      }),
      place: new Map(frames.value.map(({ key, pixelsPerKm, center, place }) => {
        const [x, y] = map.value.project(place)
        const size = map.value.pixelsPerKm / pixelsPerKm
        return [key, { scale: size, x: x - center[0] * size, y: y - center[1] * size, opacity: 0 }]
      })),
    }
  })

  function placedLabels(drafts: readonly Omit<Draft, 'rect'>[], obstacles: readonly { code: string, rect: CanvasRect }[]): (PlacedLabel | null)[] {
    return placeLabels(drafts.map(({ spots, ...text }) => {
      const size = sizeOf(text)
      return { ...text, size, spots: spots(size) }
    }), obstacles, stage.value)
  }

  function targetsOf(drafts: readonly Draft[], obstacles: readonly { code: string, rect: CanvasRect }[]): AtlasTarget[] {
    const labels = placedLabels(drafts, obstacles)
    return drafts.map(({ code, rect }, index) => ({ code, name: nameOf(code), rect, label: labels[index]! }))
  }

  function mapTargets(): AtlasTarget[] {
    const placed = frames.value.map(frame => ({ frame, code: frame.leadCode, rect: placeRect(frame.rect, placements.value.map.get(frame.key)!) }))
    const whole = unionOf(placed.map(({ rect }) => rect))
    const crowdedMap = placed.find(({ frame }) => frame.isCrowded)?.rect ?? null
    const insets = placed.filter(({ frame }) => !frame.isMain && !frame.isCrowded)
    const isUniform = sharedInsetScale(frames.value) !== null
    const named = new Set<AtlasFrame>()

    const drafts = [...insets, ...placed.filter(({ frame }) => frame.isMain && !frame.isCrowded)].flatMap(({ frame, code, rect }): Draft[] => {
      if (named.has(frame)) {
        return []
      }
      // Two insets side by side at the same scale share a label
      const twin = !isUniform && !frame.isMain && insets.find(other => other.frame !== frame && !named.has(other.frame)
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
        detail: frame.territories.length === 1 && !twin ? presenceText(code) : '',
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

  // A crowded frame names the territories that an inset enlarges, and those with room for their name
  const enlargedCodes = computed(() => new Set(frames.value.flatMap(({ enlarges, leadCode }) => enlarges ? [leadCode] : [])))

  function scaleTargets(): AtlasTarget[] {
    const whole = frames.value.filter(({ enlarges }) => !enlarges)
    const drafts = whole.flatMap((frame): Draft[] => {
      const placement = placements.value.scale.get(frame.key)!
      const areaOf = ({ code }: DrawnTerritory) => territories.value.get(code)!.areaKm2
      return [...frame.territories].sort((a, b) => areaOf(b) - areaOf(a)).flatMap((territory) => {
        const { code, anchor } = territory
        const rect = placeRect(territory.rect, placement)
        const holdsName = anchor !== null && heightOf(rect) > 40 && widthOf(rect) > textWidth(nameOf(code), 'name') + 16
        if (frame.isCrowded && !enlargedCodes.value.has(code) && !holdsName) {
          return []
        }
        const isInside = frame.isCrowded ? holdsName : isRoomy(territory, placement.scale)
        const kind = isInside ? 'large' : isArchipelagoOf(frame, placement.scale) ? 'archipelago' : 'plain'
        return [{
          code,
          rect,
          lines: [nameOf(code)],
          detail: presenceText(code),
          // Among its neighbours, a name out of its shape would name another one
          spots: size => shapeLabelSpots(rect, size, kind, anchor && placePoint(anchor, placement)).slice(0, frame.isCrowded && isInside ? 1 : undefined),
        }]
      })
    })
    const obstacles = whole.filter(({ isCrowded, isMain }) => !isCrowded && !isMain)
      .map(frame => ({ code: frame.leadCode, rect: placeRect(frame.content, placements.value.scale.get(frame.key)!) }))
    return targetsOf(drafts, obstacles)
  }

  function placeTargets(): AtlasTarget[] {
    const crowd = new Set(frames.value.filter(({ isCrowded }) => isCrowded).flatMap(frame => frame.territories.map(({ code }) => code)))
    const named = measures.value.territories
      .filter(({ code }) => !crowd.has(code) || enlargedCodes.value.has(code))
    const drafts = named.map((territory): Draft => {
      const mark = map.value.project(territory.centroid)
      const rect = { left: mark[0] - MARK_SIZE, top: mark[1] - MARK_SIZE, right: mark[0] + MARK_SIZE, bottom: mark[1] + MARK_SIZE }
      return {
        code: territory.code,
        rect,
        lines: [nameOf(territory.code)],
        detail: presenceText(territory.code),
        spots: size => markLabelSpots(mark, size, stage.value),
      }
    })
    return targetsOf(drafts, drafts)
  }

  const targets = { map: computed(mapTargets), scale: computed(scaleTargets), place: computed(placeTargets) }

  return { frames, territories, placements, targets, map, land, presenceText, worldError, loadWorld }
}
