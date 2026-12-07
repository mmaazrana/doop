import { useEffect, useState } from 'react'

import { Toast, ToastAction, ToastSpinner } from '@/components/ui/toast'
import { useT } from '@/lib/i18n'
import { retryNow, useSaveStatus } from '@/lib/saveStatus'
import { useStore } from '@/lib/store'

/** Edits waiting on the network, as Figma shows them: a toast that stays until
 *  they land (they are sent again in the background meanwhile), "All changes
 *  saved" once they have, and the browser's leave warning while they wait. */
export function useSaveStatusNotices(): boolean {
  const t = useT()
  const unsaved = useSaveStatus((s) => s.unsaved > 0)

  useEffect(
    () =>
      useSaveStatus.subscribe((now, before) => {
        if (now.recoveries > before.recoveries) useStore.getState().pushNotice(t('canvas.allSaved'))
      }),
    [t],
  )

  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  return unsaved
}

export function UnsavedToast() {
  const t = useT()
  return (
    <Toast role="alert" status>
      <ToastSpinner className="size-3" />
      {t('canvas.unsavedChanges')}
      <ToastAction className="px-2 py-0.5 text-label" onClick={retryNow}>
        {t('canvas.retrySave')}
      </ToastAction>
    </Toast>
  )
}

/** True once the room has been gone a moment after having been there: a blip
 *  shows nothing, and the first connection is not a reconnection. */
export function useReconnecting(connected: boolean): boolean {
  const [joined, setJoined] = useState(connected)
  const [late, setLate] = useState(false)
  if (connected && !joined) setJoined(true)
  if (connected && late) setLate(false)
  useEffect(() => {
    if (connected || !joined) return
    const timer = window.setTimeout(() => setLate(true), RECONNECT_GRACE_MS)
    return () => window.clearTimeout(timer)
  }, [connected, joined])
  return !connected && late
}

const RECONNECT_GRACE_MS = 1500

export function ReconnectingToast() {
  const t = useT()
  return (
    <Toast status>
      <ToastSpinner className="size-3" />
      {t('canvas.reconnecting')}
    </Toast>
  )
}
