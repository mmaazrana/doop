// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import type { ElementComment } from '../shared/types.ts'

vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() } }))

const { useStore } = await import('../src/lib/store')

it('keeps an open thread in the browser past 100 newer replies', () => {
  const root: ElementComment = { id: 'root', canvasId: 'c', frameId: 'f', snippet: '', from: 'a', text: 'root', at: 0 }
  useStore.getState().setComments([root])
  for (let i = 1; i <= 100; i++) {
    useStore.getState().upsertComment({ ...root, id: `r${i}`, parentId: root.id, text: `reply ${i}`, at: i })
  }
  const ids = useStore.getState().comments.map((c) => c.id)
  expect(ids).toContain(root.id)
  expect(ids).toHaveLength(101)
})
