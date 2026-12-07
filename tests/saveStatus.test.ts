// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { req } from '../src/lib/api'
import { useSaveStatus } from '../src/lib/saveStatus'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const write = (text: string) => req('/api/frames/review', { method: 'PATCH', body: text })

it('replays a disconnected frame edit before a newer edit to that frame', async () => {
  vi.useFakeTimers()
  const applied: string[] = []
  const send = vi.fn((_url: string, init: RequestInit) => {
    applied.push(String(init.body))
    return Promise.resolve(Response.json({}))
  })
  send.mockRejectedValueOnce(new TypeError('offline'))
  vi.stubGlobal('fetch', send)
  const older = write('older')
  const newer = write('newer')
  await vi.runAllTimersAsync()
  await Promise.all([older, newer])
  expect(applied).toEqual(['older', 'newer'])
})

it('does not announce a recovery when the server rejects a retried edit', async () => {
  vi.useFakeTimers()
  const send = vi
    .fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValue(Response.json({ error: 'conflict' }, { status: 409 }))
  vi.stubGlobal('fetch', send)
  const recoveries = useSaveStatus.getState().recoveries
  const rejected = expect(write('stale')).rejects.toMatchObject({ status: 409 })
  await vi.advanceTimersByTimeAsync(1000)
  expect(useSaveStatus.getState().unsaved).toBeTruthy()
  await vi.runAllTimersAsync()
  await rejected
  expect(useSaveStatus.getState().recoveries).toBe(recoveries)
  expect(useSaveStatus.getState().unsaved).toBeFalsy()
})
