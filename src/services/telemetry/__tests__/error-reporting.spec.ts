import { beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.fn()
const createErrorClient = vi.fn(() => send)
let sendErrorReport: typeof import('../error-reporting').sendErrorReport

const SITE_POSITION = 'https://site.test/index.js:1:2'

function errorAt(position: string, message = 'x is undefined', name = 'TypeError') {
  return Object.assign(new Error(message), { name, stack: `${name}: ${message}\n    at draw (${position})\n    at render (https://site.test/index.js:9:9)` })
}

describe('sendErrorReport', () => {
  // The module counts the reports of a page
  beforeEach(async () => {
    vi.resetModules()
    vi.clearAllMocks()
    vi.doMock('../error-client', () => ({ createErrorClient }));
    ({ sendErrorReport } = await import('../error-reporting'))
  })

  it('sends an error with the path of the page, and creates one client', async () => {
    const first = errorAt(SITE_POSITION)
    const second = errorAt(SITE_POSITION, 'y is undefined')
    await Promise.all([sendErrorReport(first, '/'), sendErrorReport(second, '/about')])

    expect(send.mock.calls).toEqual([[first, '/'], [second, '/about']])
    expect(createErrorClient).toHaveBeenCalledOnce()
  })

  it('sends the same error once, and the same message from another place', async () => {
    await sendErrorReport(errorAt(SITE_POSITION), '/')
    await sendErrorReport(errorAt(SITE_POSITION), '/')
    expect(send).toHaveBeenCalledOnce()

    await sendErrorReport(errorAt('https://site.test/index.js:3:4'), '/')
    expect(send).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['a warning of ResizeObserver, without an error', null],
    ['a rejection with a text', 'refused'],
    ['a failure of the network in Chrome', errorAt(SITE_POSITION, 'Failed to fetch')],
    ['a failure of the network in Firefox', errorAt(SITE_POSITION, 'NetworkError when attempting to fetch resource.')],
    ['a failure of the network in Safari', errorAt(SITE_POSITION, 'Load failed')],
    ['an interrupted request', errorAt(SITE_POSITION, 'The operation was aborted', 'AbortError')],
    ['an error whose stack goes through an extension', errorAt('chrome-extension://abc/content.js:1:2')],
  ])('leaves out %s, without loading the library', async (_title, error) => {
    await sendErrorReport(error, '/')

    expect(createErrorClient).not.toHaveBeenCalled()
  })

  it('stops after ten errors, without counting the ones left out', async () => {
    for (let index = 0; index < 12; index++) {
      await sendErrorReport(errorAt(SITE_POSITION, `Failed to fetch ${index}`), '/')
      await sendErrorReport(errorAt(SITE_POSITION, `error ${index}`), '/')
    }

    expect(send).toHaveBeenCalledTimes(10)
  })

  it('loses the error whose client fails, and tries again at the next one', async () => {
    createErrorClient.mockImplementationOnce(() => {
      throw new TypeError('Failed to fetch dynamically imported module')
    })

    await expect(sendErrorReport(errorAt(SITE_POSITION), '/')).resolves.toBeUndefined()
    expect(send).not.toHaveBeenCalled()

    await sendErrorReport(errorAt(SITE_POSITION, 'y is undefined'), '/')
    expect(send).toHaveBeenCalledOnce()
  })
})
