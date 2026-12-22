import type { AudienceEvent } from '@/core/telemetry/audience'
import { UMAMI_ORIGIN } from '@/core/telemetry/endpoints'

// The callers do not wait for the answer. keepalive lets the event leave when the person leaves the page
export async function sendAudienceEvent(event: AudienceEvent): Promise<void> {
  try {
    await fetch(`${UMAMI_ORIGIN}/api/send`, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    })
  }
  catch {
    // The event is lost without a message, whether the service is unreachable or an extension of the browser replaces fetch
  }
}
