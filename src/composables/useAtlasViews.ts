import type { Ref } from 'vue'
import type { AtlasFrame, AtlasViewId, DrawnTerritory, Placement } from '@/core/atlas-views'
import type { LabelRequest, LabelText, PlacedLabel } from '@/core/atlas-views/labels'
import type { TerritoryMeasure } from '@/core/measures'
import type { CanvasRect, CanvasSize } from '@/core/positioning'
import type { PresetPreviewSource } from '@/stores/examples'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAtlasFacts } from '@/composables/useAtlasFacts'
import { useTextWidth } from '@/composables/useTextWidth'
import { useWorldCountries } from '@/composables/useWorldCountries'
import { isMapNamed, isNarrow, mapPlacement, placePoint, placeRect, sameScalePlacements, sharedInsetScale, unionOf } from '@/core/atlas-views'
import { barAt, frameLabelSpots, labelSize, markLabelSpots, placeLabels, shapeLabelSpots, splitName } from '@/core/atlas-views/labels'
import { scaleBarFor } from '@/core/view'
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
const BAR_LENGTH = 48

const heightOf = ({ top, bottom }: CanvasRect) => bottom - top
const widthOf = ({ left, right }: CanvasRect) => right - left
const isRoomy = ({ rect, fill }: Pick<DrawnTerritory, 'rect' | 'fill'>, scale: number) => fill > 0.2 && heightOf(rect) * scale > 90 && widthOf(rect) * scale > 120

// The map of an atlas in its three views, on a stage of a given size
// The distances start from the active territory
export function useAtlasViews(source: Ref<PresetPreviewSource>, stage: Ref<CanvasSize>, nameOf: (code: string) => string, activeCode: Ref<string | undefined>) {
  const { t } = useI18n()
  const textWidth = useTextWidth()
  const { world, error: worldError, load: loadWorld } = useWorldCountries()

  const measures = computed(() => measureTerritories(source.value.config, source.value.territories))
  const territories = computed(() => new Map(measures.value.territories.map(territory => [territory.code, territory])))
  const frames = computed(() => atlasFrames(source.value.config, source.value.territories, measures.value))
  const { areaText, distanceText, kilometers, factsOf } = useAtlasFacts()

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
        const texts = frame.territories.map(({ code }) => sizeOf({ lines: [nameOf(code)], detail: isNarrow(stage.value) ? '' : 'km²' }))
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
    }), obstacles, stage.value).map(label => label && {
      ...label,
      ...label.barLength && { bar: barAt(label, label.barLength, textWidth(label.detail, 'detail')) },
    })
  }

  function barText(pixelsPerKm: number): Pick<LabelText, 'detail' | 'barLength'> {
    const bar = scaleBarFor(1 / pixelsPerKm, BAR_LENGTH)
    return bar ? { detail: kilometers(bar.kilometers), barLength: bar.length } : { detail: '' }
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
        ...isUniform ? { detail: '' } : barText(frame.pixelsPerKm * placements.value.map.get(frame.key)!.scale),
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
          detail: isNarrow(stage.value) ? '' : areaText(territories.value.get(code)!),
          // Among its neighbours, a name out of its shape would name another one
          spots: size => shapeLabelSpots(rect, size, kind, anchor && placePoint(anchor, placement)).slice(0, frame.isCrowded && isInside ? 1 : undefined),
        }]
      })
    })
    const obstacles = whole.filter(({ isCrowded, isMain }) => !isCrowded && !isMain)
      .map(frame => ({ code: frame.leadCode, rect: placeRect(frame.content, placements.value.scale.get(frame.key)!) }))
    return targetsOf(drafts, obstacles)
  }

  const describePresence = ({ frames: shownIn }: TerritoryMeasure, distance: string) => shownIn.length > 0 ? distance : distance ? t('atlasPage.facts.distanceAbsent', { distance }) : t('atlasPage.facts.absent')

  function placeTargets(): AtlasTarget[] {
    const crowd = new Set(frames.value.filter(({ isCrowded }) => isCrowded).flatMap(frame => frame.territories.map(({ code }) => code)))
    const named = measures.value.territories
      .filter(({ code }) => !crowd.has(code) || enlargedCodes.value.has(code))
    const active = territories.value.get(activeCode.value ?? '')
    const drafts = named.map((territory): Draft => {
      const mark = map.value.project(territory.centroid)
      const rect = { left: mark[0] - MARK_SIZE, top: mark[1] - MARK_SIZE, right: mark[0] + MARK_SIZE, bottom: mark[1] + MARK_SIZE }
      return {
        code: territory.code,
        rect,
        lines: [nameOf(territory.code)],
        detail: describePresence(territory, active && active !== territory ? distanceText(active, territory) : ''),
        detailRoom: textWidth(describePresence(territory, kilometers(20000)), 'detail'),
        spots: size => markLabelSpots(mark, size, stage.value),
      }
    })
    return targetsOf(drafts, drafts)
  }

  const targets = { map: computed(mapTargets), scale: computed(scaleTargets), place: computed(placeTargets) }

  // From the active territory to the named ones
  const ways = computed(() => {
    const active = territories.value.get(activeCode.value ?? '')
    return active
      ? targets.place.value.filter(({ code }) => code !== active.code).map(({ code }) => ({ code, path: map.value.wayBetween(active.centroid, territories.value.get(code)!.centroid) }))
      : []
  })

  // The scale bar of the main map, when it holds too many territories to have a name, and the one shared by the shapes at one scale
  const captions = computed((): Record<AtlasViewId, PlacedLabel | null> => {
    const main = frames.value.find(({ isMain }) => isMain)!
    const placement = placements.value.map.get(main.key)!
    const rect = placeRect(main.rect, placement)
    const insets = frames.value.filter(frame => frame !== main).map(({ key, rect: inset }) => ({ code: key, rect: placeRect(inset, placement) }))
    const { width, height } = stage.value
    const corner = (size: CanvasSize, y: number) => [{ x: 14, y, anchor: 'start' as const }, { x: width - 14, y, anchor: 'end' as const }].map(spot => ({ ...spot, y: y === 0 ? 8 : height - size.height - 8 }))
    const mapNames = targets.map.value.flatMap(({ code, label }) => label ? [{ code, rect: label.rect }] : [])
    const [onMap] = main.isCrowded
      ? placedLabels([{ code: main.key, lines: [], ...barText(main.pixelsPerKm * placement.scale), spots: size => frameLabelSpots(main, rect, size, rect, { crowdedMap: null, isUniform: false }) }], [...insets, ...mapNames])
      : []
    const shapes = frames.value.filter(({ enlarges }) => !enlarges).flatMap(frame => frame.territories.map(({ code, rect: onCanvas }) => ({ code, rect: placeRect(onCanvas, placements.value.scale.get(frame.key)!) })))
    const names = targets.scale.value.flatMap(({ code, label }) => label ? [{ code, rect: label.rect }] : [])
    const [atOneScale] = placedLabels([{ code: '', lines: [], ...barText(main.pixelsPerKm * placements.value.scale.get(main.key)!.scale), spots: size => [...corner(size, height), ...corner(size, 0)] }], [...shapes, ...names])
    return { map: onMap ?? null, scale: atOneScale ?? null, place: null }
  })

  return { frames, territories, placements, targets, captions, map, land, ways, factsOf, worldError, loadWorld }
}
