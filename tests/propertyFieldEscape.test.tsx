// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { NumberField, TextField, ColorField } = await import('../src/components/ui/property-field')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
const windowKeys = vi.fn()

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  window.addEventListener('keydown', windowKeys)
})

afterEach(() => {
  window.removeEventListener('keydown', windowKeys)
  act(() => root.unmount())
  container.remove()
  windowKeys.mockReset()
})

function typeThenEscape(field: HTMLInputElement, text: string) {
  act(() => {
    field.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => {
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  })
}

it.each([
  [
    'number',
    (onCommit: () => void) => <NumberField label="W" value={528} unit="px" onCommit={onCommit} />,
    '600',
    '528',
  ],
  ['text', (onCommit: () => void) => <TextField label="Name" value="Hero" onCommit={onCommit} />, 'Footer', 'Hero'],
  [
    'colour',
    (onCommit: () => void) => <ColorField label="Fill" value="#111111" onCommit={onCommit} />,
    'ff0000',
    '111111',
  ],
])('Escape in a %s field drops the typing, leaves the field, and goes no further', (_, field, typed, kept) => {
  const onCommit = vi.fn()
  act(() => root.render(field(onCommit)))
  const input = container.querySelector<HTMLInputElement>('input:not([type="color"])')!
  typeThenEscape(input, typed)
  expect(onCommit).not.toHaveBeenCalled()
  expect(input.value.replace('#', '')).toBe(kept)
  expect(document.activeElement).not.toBe(input)
  expect(windowKeys).not.toHaveBeenCalled()
})
