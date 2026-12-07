import { useEffect } from 'react'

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
    <Toast role="alert">
      <ToastSpinner />
      {t('canvas.unsavedChanges')}
      <ToastAction onClick={retryNow}>{t('canvas.retrySave')}</ToastAction>
    </Toast>
  )
}
