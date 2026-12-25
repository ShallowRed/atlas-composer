// The report of an unexpected error, in the format of Sentry, which GlitchTip reads: https://develop.sentry.dev/sdk/data-model/event-payloads/

interface StackFrame {
  filename?: string
  function?: string
  lineno?: number
  colno?: number
  in_app?: boolean
}

interface ReportedException {
  type?: string
  value?: string
  stacktrace?: { frames?: StackFrame[] }
}

export interface ErrorEvent {
  event_id?: string
  timestamp?: number
  platform?: string
  level?: 'fatal' | 'error' | 'warning' | 'log' | 'info' | 'debug'
  // The commit of the site
  release?: string
  // The path of the page, as its route declares it
  transaction?: string
  request?: { headers?: Record<string, string> }
  exception?: { values?: ReportedException[] }
}

// A parameter of an address: a shared link holds a composition
const ADDRESS_PARAMETER = /[?&#][\w.~%-]+=[^\s"'&]*/g

function withoutParameters(text: string | undefined): string | undefined {
  return text?.replace(ADDRESS_PARAMETER, '')
}

// The event rebuilt from the fields listed here: a field that the library adds stays in the browser
export function keptErrorEvent({ event_id, timestamp, platform, level, release, transaction, request, exception }: ErrorEvent): ErrorEvent {
  const userAgent = request?.headers?.['User-Agent']
  return {
    event_id,
    timestamp,
    platform,
    level,
    release,
    transaction,
    request: userAgent === undefined ? undefined : { headers: { 'User-Agent': userAgent } },
    exception: {
      values: exception?.values?.map(({ type, value, stacktrace }) => ({
        type,
        value: withoutParameters(value),
        stacktrace: {
          frames: stacktrace?.frames?.map(({ filename, function: name, lineno, colno, in_app }) => ({ filename: withoutParameters(filename), function: name, lineno, colno, in_app })),
        },
      })),
    },
  }
}
