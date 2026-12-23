import type { AtlasId, PresetId } from '@/types/branded'

// The events of the audience measurement, in the format of Umami: https://docs.umami.is/docs/api/sending-stats

// The labels that a link to the site can carry, for example ?utm_source=observable&utm_campaign=france-overseas-scales-fr
const LINK_LABELS = ['utm_source', 'utm_campaign'] as const
const LABEL_VALUE = /^[\w.-]{1,50}$/

// The page and the browser that send an event
export interface Visit {
  website: string
  hostname: string
  language: string
}

export interface AudienceEvent {
  type: 'event'
  payload: Visit & {
    url: string
    title?: string
    referrer?: string
    name?: string
    data?: Record<string, string>
  }
}

// How an atlas was opened: without a choice, by an address that names it, by the saved composition, or in the editor
export type AtlasOpeningVia = 'default' | 'link' | 'saved' | 'choice'

// What a person does in the editor, once it succeeded. The values are listed here: a name or a content that the person wrote has no place in it
export type AudienceAction
  = | { name: 'atlas-opened', via: AtlasOpeningVia }
    | { name: 'preset-applied' }
    | { name: 'map-exported', format: 'json', method: 'download' | 'copy' }
    | { name: 'map-exported', format: 'geojson' | 'svg' | 'png', method: 'download' }
    | { name: 'link-copied' }

// The map on which the action bears. The free world, a proposal and an imported file have no preset
export interface MeasuredMap {
  atlasId: AtlasId
  presetId: PresetId | null
}

export interface PageView {
  // The path of the page, as its route declares it
  path: string
  title: string
  query: Record<string, unknown>
  // The address of the previous document, and the origin of the site
  referrer: string
  origin: string
}

function linkLabels(query: Record<string, unknown>): string {
  const labels = new URLSearchParams()
  for (const name of LINK_LABELS) {
    const value = query[name]
    if (typeof value === 'string' && LABEL_VALUE.test(value)) {
      labels.set(name, value)
    }
  }
  const text = labels.toString()
  return text && `?${text}`
}

// The origin of the site from which the person comes, empty for the site itself and for an address without origin, such as android-app://
function externalOrigin(referrer: string, origin: string): string {
  try {
    const from = new URL(referrer).origin
    return from === 'null' || from === origin ? '' : from
  }
  catch {
    return ''
  }
}

export function pageViewEvent({ path, title, query, referrer, origin }: PageView, visit: Visit): AudienceEvent {
  return {
    type: 'event',
    payload: { ...visit, url: `${path}${linkLabels(query)}`, title, referrer: externalOrigin(referrer, origin) },
  }
}

export function actionEvent({ name, ...values }: AudienceAction, { atlasId, presetId }: MeasuredMap, path: string, visit: Visit): AudienceEvent {
  return {
    type: 'event',
    payload: { ...visit, url: path, name, data: { atlas: atlasId, preset: presetId ?? 'none', ...values } },
  }
}
