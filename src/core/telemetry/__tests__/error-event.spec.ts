import type { ErrorEvent } from '../error-event'
import { expect, it } from 'vitest'
import { keptErrorEvent } from '../error-event'

const SITE = 'https://shallowred.github.io/atlas-composer/'
const sent = (event: object) => JSON.parse(JSON.stringify(keptErrorEvent(event as ErrorEvent)))

const EVENT = {
  event_id: '1',
  timestamp: 1,
  platform: 'javascript',
  level: 'error',
  release: 'abc123',
  transaction: '/atlas',
  request: { headers: { 'User-Agent': 'Firefox' } },
  exception: { values: [{ type: 'TypeError', value: 'x is undefined', stacktrace: { frames: [{ filename: `${SITE}assets/index.js`, function: 'draw', lineno: 1, colno: 2, in_app: true }] } }] },
}

it('keeps the declared fields', () => {
  expect(sent(EVENT)).toEqual(EVENT)
})

it('leaves out every other field, at each level', () => {
  const [exception] = EVENT.exception.values
  const [frame] = exception!.stacktrace.frames

  expect(sent({
    ...EVENT,
    user: { ip_address: '192.0.2.1' },
    breadcrumbs: [{ message: 'click' }],
    contexts: { vue: { props: { name: 'My zone' } } },
    extra: { file: 'my-map.json' },
    request: { url: `${SITE}?atlas=france`, headers: { 'User-Agent': 'Firefox', 'Referer': SITE } },
    exception: { values: [{ ...exception, mechanism: { data: 'x' }, stacktrace: { frames: [{ ...frame, vars: { name: 'My zone' }, context_line: 'x' }] } }] },
  })).toEqual(EVENT)
})

it('removes the parameters of an address from a message and from the name of a file', () => {
  const [exception] = sent({
    exception: { values: [{ type: 'Error', value: `Refused ${SITE}?atlas=france&t=%7B%22s_FR-GP%22%3A1.5%7D, why?`, stacktrace: { frames: [{ filename: `${SITE}?atlas=france&preset=x` }] } }] },
  }).exception.values

  expect(exception.value).toBe(`Refused ${SITE} why?`)
  expect(exception.stacktrace.frames[0].filename).toBe(SITE)
})

it.each(['?atlas=france#composition=eJyrVkrOSSxW', '#composition=eJyrVkrOSSxW'])('removes the composition of the link %s', (link) => {
  const [exception] = sent({
    exception: { values: [{ type: 'Error', value: `Refused ${SITE}${link} why?`, stacktrace: { frames: [{ filename: `${SITE}${link}` }] } }] },
  }).exception.values

  expect(exception.value).toBe(`Refused ${SITE} why?`)
  expect(exception.stacktrace.frames[0].filename).toBe(SITE)
})
