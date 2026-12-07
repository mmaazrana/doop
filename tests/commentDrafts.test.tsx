// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Canvas, ElementComment } from '../shared/types'

vi.mock('../src/lib/posthog', () => ({ posthog: { capture: vi.fn() } }))
vi.mock('../src/components/TeamAllowance', () => ({ isResidentLimit: () => false }))

const { CommentsPanel } = await import('../src/components/CommentsPanel')
const { CommentComposer, CommentThread } = await import('../src/components/CommentPopovers')
const { useStore } = await import('../src/lib/store')
const { api } = await import('../src/lib/api')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

const ROOT: ElementComment = { id: 'k', canvasId: 'c', frameId: 'f', from: 'Bob', text: 'Hi', at: 1, snippet: '' }

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  vi.spyOn(api, 'canvasPeople').mockResolvedValue([])
  useStore.setState({
    canvas: { id: 'c', pages: [{ id: 'p', name: 'Page' }], frames: [{ id: 'f', pageId: 'p', name: 'Hero' }] } as Canvas,
    activePageId: 'p',
    comments: [ROOT],
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  vi.restoreAllMocks()
})

const settle = () => act(() => new Promise((r) => setTimeout(r, 20)))

function type(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const proto = field instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
  act(() => {
    field.focus()
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
  if (!found) throw new Error(`no button "${label}" in: ${container.textContent}`)
  return found
}

it('keeps a comment draft when posting fails, and posts it once per press', async () => {
  let fail = true
  const onSubmit = vi.fn(() => (fail ? Promise.reject(new Error('offline')) : new Promise<void>(() => {})))
  await act(async () => root.render(<CommentComposer onSubmit={onSubmit} onCancel={() => {}} />))
  const field = container.querySelector('textarea')!
  type(field, 'Make the title bigger')
  await act(async () => button('Post').click())
  await settle()
  expect(field.value).toBe('Make the title bigger')
  expect(container.textContent).toContain('could not be posted')
  fail = false
  await act(async () => button('Post').click())
  await act(async () => button('Posting…').click())
  expect(onSubmit).toHaveBeenCalledTimes(2)
  expect(onSubmit).toHaveBeenLastCalledWith('Make the title bigger', [])
})

it('sends a typed reply before resolving from the Comments panel, and keeps it when the reply fails', async () => {
  const reply = vi
    .spyOn(api, 'replyComment')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(undefined as never)
  const resolve = vi.spyOn(api, 'resolveComment').mockResolvedValue(undefined as never)
  await act(async () => root.render(<CommentsPanel />))
  const input = container.querySelector('input')!
  type(input, 'Fixed in v2')
  await act(async () => button('Reply and resolve').click())
  await settle()
  expect(resolve).not.toHaveBeenCalled()
  expect(input.value).toBe('Fixed in v2')
  await act(async () => button('Reply and resolve').click())
  await settle()
  expect(reply).toHaveBeenLastCalledWith('k', 'Fixed in v2', [])
  expect(resolve).toHaveBeenCalledWith('k')
})

it('reopens a resolved thread from the Comments panel', async () => {
  const reopen = vi.spyOn(api, 'reopenComment').mockResolvedValue(undefined as never)
  useStore.setState({ comments: [{ ...ROOT, resolvedAt: 5, resolvedBy: 'Bob' }] })
  await act(async () => root.render(<CommentsPanel />))
  const resolvedTab = [...container.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Resolved'))!
  act(() => {
    resolvedTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await act(async () => button('Reopen').click())
  expect(reopen).toHaveBeenCalledWith('k')
})

it('sends a typed reply before resolving a pinned thread', async () => {
  const onReply = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
  const onResolve = vi.fn()
  await act(async () =>
    root.render(<CommentThread thread={[ROOT]} onReply={onReply} onResolve={onResolve} onRetry={() => {}} />),
  )
  const field = container.querySelector('textarea')!
  type(field, 'Done')
  await act(async () => button('Reply and resolve').click())
  await settle()
  expect(onResolve).not.toHaveBeenCalled()
  expect(field.value).toBe('Done')
  await act(async () => button('Reply and resolve').click())
  await settle()
  expect(onReply).toHaveBeenLastCalledWith('Done', [])
  expect(onResolve).toHaveBeenCalledOnce()
})
