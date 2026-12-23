// An error of the drawing can come back at each render
const MAX_REPORTS = 10

// The failures of the network in Chrome, Firefox and Safari, which the site explains to the person, and the requests that the site interrupts
const IGNORED_ERRORS = ['Failed to fetch', 'NetworkError when attempting', 'Load failed', 'AbortError']
const EXTENSION_ADDRESS = /\b(?:chrome|moz|safari-web)-extension:\/\//

const reported = new Set<string>()
let client: Promise<(error: Error, path: string) => void> | undefined

function isDefect({ name, message, stack }: Error): boolean {
  const title = `${name}: ${message}`
  return !IGNORED_ERRORS.some(ignored => title.includes(ignored)) && !EXTENSION_ADDRESS.test(stack ?? '')
}

// The first line of the stack that has a position: Chrome writes the message above it
function identityOf({ name, message, stack }: Error): string {
  return [name, message, stack?.split('\n').find(line => /:\d+:\d+/.test(line))].join('\n')
}

// Loads the library at the first report. The callers do not wait, and a report that does not leave is lost without a message.
// A value that is not an Error has no stack to read, such as the empty error of a script of another origin
export async function sendErrorReport(error: unknown, path: string): Promise<void> {
  if (!(error instanceof Error) || !isDefect(error)) {
    return
  }
  const identity = identityOf(error)
  if (reported.has(identity) || reported.size >= MAX_REPORTS) {
    return
  }
  reported.add(identity)
  try {
    // eslint-disable-next-line no-restricted-syntax -- the only load of the client
    client ??= import('./error-client').then(({ createErrorClient }) => createErrorClient())
    const send = await client
    send(error, path)
  }
  catch {
    // The next error tries again
    client = undefined
  }
}
