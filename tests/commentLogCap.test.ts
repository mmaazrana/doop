import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ElementComment, Frame } from '../shared/types.ts'
import { COMMENT_LOG_CAP, trimCommentLog } from '../shared/comments.ts'

vi.mock('../server/db/persist.ts', () => ({
  refreshAssetRefs: () => {},
  saveFrame: () => {},
  saveFrameNow: async () => {},
  saveCanvas: () => {},
  saveTask: () => {},
  saveFeedback: () => {},
  saveComment: () => {},
  saveActivity: () => {},
  saveDecision: () => {},
  saveProposal: () => {},
}))

const actions = await import('../server/actions.ts')
const { store } = await import('../server/store.ts')

const CANVAS = 'canvas-1'
const FRAME: Frame = {
  id: 'f1',
  canvasId: CANVAS,
  name: 'Hero',
  html: '<h1>Hi</h1><p/>',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: 'alice',
}

function message(id: string, at: number, extra: Partial<ElementComment> = {}): ElementComment {
  return { id, canvasId: CANVAS, frameId: FRAME.id, snippet: '', from: 'alice', text: id, at, ...extra }
}

/** Newest first, as the log keeps it: a root with `replies` replies after it. */
function thread(rootId: string, startAt: number, replies: number, resolved = false): ElementComment[] {
  const resolvedAt = resolved ? startAt + replies + 1 : undefined
  const done = resolvedAt ? { resolvedAt, resolvedBy: 'alice' } : {}
  const list = [message(rootId, startAt, done)]
  for (let i = 1; i <= replies; i++) list.push(message(`${rootId}-r${i}`, startAt + i, { parentId: rootId, ...done }))
  return list.reverse()
}

describe('trimCommentLog', () => {
  it('keeps an open thread whose root is older than the cap', () => {
    const log = thread('open', 0, COMMENT_LOG_CAP)
    expect(trimCommentLog(log)).toEqual(log)
  })

  it('drops the oldest resolved threads whole, never a part of one', () => {
    const old = thread('old', 0, 2, true)
    const recent = Array.from({ length: COMMENT_LOG_CAP - 1 }, (_, i) => message(`n${i}`, 10 + i)).reverse()
    const kept = trimCommentLog([...recent, ...old])
    expect(kept).toEqual(recent)
  })

  it('makes room for open threads before resolved ones', () => {
    const open = thread('open', 0, 60)
    const resolved = thread('done', 100, 60, true)
    const kept = trimCommentLog([...resolved, ...open])
    expect(kept.map((c) => c.id)).toEqual(open.map((c) => c.id))
  })
})

describe('the server comment log', () => {
  beforeEach(() => {
    actions.wire(
      () => {},
      () => {},
    )
    actions.hydrateLogs({
      tasks: new Map(),
      feedback: new Map(),
      comments: new Map([[CANVAS, []]]),
      activity: new Map(),
      decisions: new Map(),
      proposals: new Map(),
    })
    vi.spyOn(store, 'getFrame').mockImplementation((id) => (id === FRAME.id ? FRAME : undefined))
    vi.spyOn(store, 'updateFrame').mockImplementation((id, patch) => {
      const f = store.getFrame(id)
      return f ? Object.assign(f, patch) : undefined
    })
  })

  it('keeps an open thread and every reply through its 100th reply', async () => {
    const root = (await actions.addElementComment(
      FRAME.id,
      { selector: 'h1', snippet: '<h1>Hi</h1>', text: 'Too small' },
      'alice',
    ))!
    for (let i = 1; i <= COMMENT_LOG_CAP; i++) actions.replyToComment(root.id, `reply ${i}`, 'bob')
    const thread = actions.commentThread(root)
    expect(thread[0]?.id).toBe(root.id)
    expect(thread).toHaveLength(COMMENT_LOG_CAP + 1)
    expect(actions.replyToComment(root.id, 'still open', 'bob')).toBeDefined()
  })
})
