import { parseColor, swatchValue } from './colorModel'
import { currentPageCanvas } from './pages'

const COLOR_IN_SOURCE = /#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\([^()]*\)|hsla?\([^()]*\)/gi

/** The colours a page's frames are written with, most used first, as the
 *  colour picker's "On this page" swatches (Figma's document colours).
 *  Read from the frames' source when the picker opens, so it costs nothing
 *  while closed. */
export function pageColors(limit = 32): string[] {
  const frames = currentPageCanvas()?.frames ?? []
  return colorsIn(
    frames.map((frame) => frame.html ?? ''),
    limit,
  )
}

export function colorsIn(sources: readonly string[], limit = 32): string[] {
  const counts = new Map<string, number>()
  for (const source of sources) {
    for (const match of source.matchAll(COLOR_IN_SOURCE)) {
      const color = parseColor(match[0])
      if (!color || color.a === 0) continue
      const key = swatchValue(color)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([color]) => color)
}
