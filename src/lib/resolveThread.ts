import { canCommentOpenCanvas, useStore } from './store'
import { api, errorMessage } from './api'
import { t } from './i18n'
import { posthog } from './posthog'

const resolving = new Set<string>()

export async function resolveThread(id: string): Promise<void> {
  if (!canCommentOpenCanvas(useStore.getState()) || resolving.has(id)) return
  resolving.add(id)
  try {
    await api.resolveComment(id)
    posthog.capture('element_comment_resolved')
  } catch (err) {
    useStore.getState().pushNotice(errorMessage(err, t('stage.resolveFailed')))
  } finally {
    resolving.delete(id)
  }
}
