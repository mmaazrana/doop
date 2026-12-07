import { create } from 'zustand'

/** Writes to a canvas that could not reach the server and are being sent
 *  again until they land (`unsaved`), and how many times every such write has
 *  landed since (`recoveries`), which the editor answers with "All changes
 *  saved". */
export const useSaveStatus = create<{ unsaved: number; recoveries: number }>(() => ({ unsaved: 0, recoveries: 0 }))

const BACKOFF_MS = [1000, 2000, 4000, 8000]
const MAX_WAIT_MS = 10_000
const TRANSIENT = new Set([502, 503, 504])
const wakers = new Set<() => void>()

/** An edit to a canvas's content that is safe to send twice: sending it again
 *  leaves the canvas as sending it once would. Creates are not. */
export function isResendableWrite(url: string, method = 'GET'): boolean {
  if (method !== 'PATCH' && method !== 'PUT') return false
  return url.startsWith('/api/frames/') || url.startsWith('/api/canvases/')
}

/** Sends now whatever is waiting to be sent again. */
export function retryNow(): void {
  for (const wake of [...wakers]) wake()
}

/** Sends `send` until the server answers with something other than a gateway
 *  error, waiting longer each time (and waking when the browser is back
 *  online). The caller's promise stays pending meanwhile, so saves keep their
 *  order. A write counts as unsaved from its second failure, so one blip
 *  never raises the toast. */
export async function sendUntilLanded(send: () => Promise<Response>): Promise<Response> {
  let attempt = 0
  let counted = false
  try {
    for (;;) {
      let res: Response | null = null
      try {
        res = await send()
      } catch (err) {
        if (!(err instanceof TypeError)) throw err
      }
      if (res && !TRANSIENT.has(res.status)) {
        if (counted) landed()
        counted = false
        return res
      }
      if (attempt >= 1 && !counted) {
        counted = true
        useSaveStatus.setState((s) => ({ unsaved: s.unsaved + 1 }))
      }
      await pause(waitFor(attempt++, res))
    }
  } finally {
    if (counted) useSaveStatus.setState((s) => ({ unsaved: s.unsaved - 1 }))
  }
}

function landed() {
  useSaveStatus.setState((s) => ({
    unsaved: s.unsaved - 1,
    recoveries: s.unsaved === 1 ? s.recoveries + 1 : s.recoveries,
  }))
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
