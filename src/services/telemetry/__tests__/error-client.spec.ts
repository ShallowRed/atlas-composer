import { expect, it, onTestFinished, vi } from 'vitest'
import { createErrorClient } from '../error-client'

interface SentEvent {
  transaction: string
  sdk: unknown
  exception: { values: { type: string, value: string, stacktrace: { frames: { filename: string }[] } }[] }
}

function capture() {
  const envelopes: [header: object, items: [header: object, event: SentEvent][]][] = []
  const report = createErrorClient(() => ({
    send: async (envelope) => {
      envelopes.push(JSON.parse(JSON.stringify(envelope)))
      return { statusCode: 200 }
    },
    flush: async () => true,
  }))
  return { report, envelopes }
}

it('sends one event for an error, with its cause, the page, the browser and the commit', async () => {
  vi.stubEnv('VITE_COMMIT_SHA', 'abc123')
  onTestFinished(() => void vi.unstubAllEnvs())
  const { report, envelopes } = capture()

  report(new TypeError('x is undefined', { cause: new Error('no geometry') }), '/atlas')
  await vi.waitFor(() => expect(envelopes).not.toEqual([]))

  expect(envelopes).toHaveLength(1)
  const [, items] = envelopes[0]!
  expect(items).toHaveLength(1)
  const [header, event] = items[0]!
  expect(header).toEqual({ type: 'event' })
  expect(Object.keys(event).sort()).toEqual(['event_id', 'exception', 'level', 'platform', 'release', 'request', 'sdk', 'timestamp', 'transaction'])
  expect(event).toMatchObject({ level: 'error', release: 'abc123', transaction: '/atlas', request: { headers: { 'User-Agent': navigator.userAgent } }, sdk: { settings: { infer_ip: 'never' } } })
  expect(event.exception.values.map(({ type, value }) => [type, value])).toEqual([['Error', 'no geometry'], ['TypeError', 'x is undefined']])
  expect(event.exception.values[1]!.stacktrace.frames.at(-1)!.filename).toContain('error-client.spec.ts')
})

it('names the page of each error', async () => {
  const { report, envelopes } = capture()

  report(new Error('first'), '/')
  report(new Error('second'), '/about')
  await vi.waitFor(() => expect(envelopes).toHaveLength(2))

  expect(envelopes.map(([, [[, event]]]) => event.transaction)).toEqual(['/', '/about'])
})
