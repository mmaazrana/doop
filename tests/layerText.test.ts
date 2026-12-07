// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { layerText, withLayerText } from '../src/lib/layers'

const doc = (body: string) => `<!doctype html><html><head></head><body>${body}</body></html>`

describe('layer text', () => {
  it('reads line breaks and notes formatting a plain edit drops', () => {
    expect(layerText(doc('<p>One<br>Two</p>'), 'p')).toEqual({ text: 'One\nTwo', formatted: false, locked: false })
    expect(layerText(doc('<p>A <strong>bold</strong> word</p>'), 'p')).toEqual({
      text: 'A bold word',
      formatted: true,
      locked: false,
    })
    expect(layerText(doc('<button><svg></svg>Go</button>'), 'button')?.locked).toBe(true)
  })

  it('writes lines back as text split by <br>', () => {
    const html = withLayerText(doc('<p class="x">Old</p>'), 'p', 'New\nline <b>')!
    expect(html).toContain('<p class="x">New<br>line &lt;b&gt;</p>')
  })
})
