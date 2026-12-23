import { BrowserClient, defaultStackParser, linkedErrorsIntegration, makeFetchTransport, Scope } from '@sentry/browser'
import { ERROR_TRACKING_DSN } from '@/core/telemetry/endpoints'
import { keptErrorEvent } from '@/core/telemetry/error-event'

// A client with the only integration listed, and without the global one of the library, which listens to the page:
// https://docs.sentry.io/platforms/javascript/best-practices/shared-environments/
export function createErrorClient(transport = makeFetchTransport): (error: Error, path: string) => void {
  const client = new BrowserClient({
    dsn: ERROR_TRACKING_DSN,
    release: import.meta.env.VITE_COMMIT_SHA,
    transport,
    stackParser: defaultStackParser,
    integrations: [linkedErrorsIntegration()],
    tracesSampleRate: 0,
    sendClientReports: false,
    sendDefaultPii: false,
    beforeSend: event => ({
      ...keptErrorEvent({ ...event, request: { headers: { 'User-Agent': navigator.userAgent } } }),
      type: undefined,
    }),
  })
  client.init()

  return (error, path) => {
    const scope = new Scope()
    scope.setClient(client)
    scope.setTransactionName(path)
    scope.captureException(error)
  }
}
