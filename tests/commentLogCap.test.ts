import { expect, it } from 'vitest'
import type { ElementComment } from '../shared/types'
import { trimCommentLog } from '../shared/comments'

it('keeps open conversations ahead of newer resolved ones and evicts whole threads', () => {
  const message = (id: string, at: number, extra: Partial<ElementComment> = {}): ElementComment => ({
    id,
    at,
    canvasId: 'c',
    from: 'Alice',
    snippet: '',
    text: id,
    ...extra,
  })
  const open = message('open', 1)
  const reply = message('reply', 2, { parentId: open.id })
  const closed = message('closed', 3, { resolvedAt: 5 })
  const closedReply = message('closedReply', 4, { parentId: closed.id, resolvedAt: 5 })
  const latest = message('latest', 6, { resolvedAt: 7 })
  expect(trimCommentLog([latest, closedReply, closed, reply, open], 4)).toEqual([latest, reply, open])
})
