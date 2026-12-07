import { create } from 'zustand'

export const useSaveStatus = create<{ unsaved: boolean; recoveries: number }>(() => ({ unsaved: false, recoveries: 0 }))

const BACKOFF_MS = [1000, 2000, 4000, 8000]
const MAX_WAIT_MS = 10_000
const TRANSIENT = new Set([502, 503, 504])
const wakers = new Set<() => void>()

const pending = new Map<string, Promise<Response>>()
let batchFailed = false

export function retryNow(): void {
  for (const wake of [...wakers]) wake()
}

export async function sendWriteInOrder(
  url: string,
  method: string | undefined,
  send: () => Promise<Response>,
): Promise<Response> {
  if (!(url.startsWith('/api/frames/') || url.startsWith('/api/canvases/'))) return send()
  if (method !== 'PATCH' && method !== 'PUT' && method !== 'DELETE') return send()
  const run = method === 'DELETE' ? send : () => retryWrite(send)
  const previous = pending.get(url)
  const current = previous ? previous.then(run, run) : run()
  pending.set(url, current)
  try {
    const response = await current
    if (!response.ok) batchFailed = true
    return response
  } catch (error) {
    batchFailed = true
    throw error
  } finally {
    if (pending.get(url) === current) pending.delete(url)
    if (pending.size === 0) {
      if (useSaveStatus.getState().unsaved)
        useSaveStatus.setState((s) => ({ unsaved: false, recoveries: s.recoveries + (batchFailed ? 0 : 1) }))
      batchFailed = false
    }
  }
}

async function retryWrite(send: () => Promise<Response>): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let res: Response | null = null
    try {
      res = await send()
    } catch (err) {
      if (!(err instanceof TypeError)) throw err
    }
    if (res && !TRANSIENT.has(res.status)) return res
    if (attempt === 1) useSaveStatus.setState({ unsaved: true })
    await pause(waitFor(attempt, res))
  }
}

function waitFor(attempt: number, res: Response | null): number {
  const retryAfter = Number(res?.headers.get('Retry-After'))
  if (retryAfter > 0) return Math.min(retryAfter * 1000, MAX_WAIT_MS)
  return BACKOFF_MS[attempt] ?? MAX_WAIT_MS
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const wake = () => {
      clearTimeout(timer)
      wakers.delete(wake)
      window.removeEventListener('online', wake)
      resolve()
    }
    const timer = setTimeout(wake, ms)
    wakers.add(wake)
    window.addEventListener('online', wake)
  })
}
