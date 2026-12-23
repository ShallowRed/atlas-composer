import type { RouteLocationNormalized } from 'vue-router'
import type { AtlasOpeningVia, AudienceAction, MeasuredMap, Visit } from '@/core/telemetry/audience'
import type { StorageError } from '@/core/types/errors'
import type { Result } from '@/core/types/result'
import { defineStore } from 'pinia'
import { readonly, ref } from 'vue'
import { actionEvent, pageViewEvent } from '@/core/telemetry/audience'
import { PUBLISHED_HOSTS, UMAMI_WEBSITE_ID } from '@/core/telemetry/endpoints'
import { readAudienceChoice, writeAudienceChoice } from '@/services/storage/audience-choice'
import { sendAudienceEvent } from '@/services/telemetry/audience-client'
import { sendErrorReport } from '@/services/telemetry/error-reporting'

type VisitedRoute = Pick<RouteLocationNormalized, 'matched' | 'query'> & { name?: RouteLocationNormalized['name'] | null }

// The path that the route declares: an unknown address can hold anything, so it has one name
function pagePath({ name, matched }: VisitedRoute): string {
  return name === 'not-found' ? '/not-found' : matched.at(-1)!.path
}

// What the site tells about its use and its unexpected errors. Components, composables and stores reach the services of src/services/telemetry/ through it,
// and it imports no other store
export const useTelemetryStore = defineStore('telemetry', () => {
  const isCounted = ref(true)
  let lastPath: string | null = null
  let hasCountedOpening = false

  // Another tab of the site can change the choice at any time. An unreadable one leaves the last known choice
  function readChoice(): void {
    const choice = readAudienceChoice()
    if (choice.ok) {
      isCounted.value = choice.value
    }
  }

  readChoice()

  // The sender of the events, or null when this visit is not counted
  function visit(): Visit | null {
    readChoice()
    const { hostname } = window.location
    return isCounted.value && PUBLISHED_HOSTS.includes(hostname)
      ? { website: UMAMI_WEBSITE_ID, hostname, language: navigator.language }
      : null
  }

  // After each navigation. A refused one leaves the person on the same page, and the removal of a shared link keeps the path
  function countPageView(to: VisitedRoute, failure?: unknown): void {
    const path = pagePath(to)
    if (failure || path === lastPath) {
      return
    }
    // The document keeps its referrer during the whole visit: only its first page comes from there
    const referrer = lastPath === null ? document.referrer : ''
    lastPath = path
    const from = visit()
    if (from) {
      sendAudienceEvent(pageViewEvent({ path, title: String(to.name), query: to.query, referrer, origin: window.location.origin }, from))
    }
  }

  function countAction(action: AudienceAction, map: MeasuredMap): void {
    const from = visit()
    if (from) {
      sendAudienceEvent(actionEvent(action, map, lastPath ?? '/', from))
    }
  }

  // The editor opens an atlas at each return from another page: an opening that no link and no choice asks for counts only when it is the first of the visit
  function countOpening(via: AtlasOpeningVia, map: MeasuredMap): void {
    const isAsked = via === 'link' || via === 'choice'
    if (isAsked || !hasCountedOpening) {
      hasCountedOpening = true
      countAction({ name: 'atlas-opened', via }, map)
    }
  }

  // An exception that no code turned into a precise message for the person. The refusal to be counted is about the audience only
  function reportError(error: unknown): void {
    if (PUBLISHED_HOSTS.includes(window.location.hostname)) {
      sendErrorReport(error, lastPath ?? '/')
    }
  }

  function setCounted(value: boolean): Result<void, StorageError> {
    const written = writeAudienceChoice(value)
    if (written.ok) {
      isCounted.value = value
    }
    return written
  }

  return { isCounted: readonly(isCounted), countPageView, countAction, countOpening, reportError, setCounted }
})
