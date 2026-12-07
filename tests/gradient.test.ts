import { describe, expect, it } from 'vitest'
import { gradientCss, insertStop, nextStopPosition, parseGradient } from '../src/lib/gradient'

describe('gradient editing', () => {
  it('distributes omitted stops and keeps coincident stops in paint order', () => {
    const model = parseGradient('linear-gradient(to right, #111, #222, #333 60%, #444 60%, #555)')!
    expect(model.angle).toBe(90)
    expect(model.stops.map((s) => s.position)).toEqual([0, 30, 60, 60, 100])
    expect(parseGradient(gradientCss(model))).toEqual(model)
  })
  it.each([
    'repeating-linear-gradient(42deg, rgba(10, 70, 40, 0.125) 5%, #fff 80%)',
    'radial-gradient(circle at 30% 70%, #123, #456, #fff)',
    'conic-gradient(from 15deg at 25% 80%, #ffc800, #fff)',
  ])('round-trips CSS geometry and opacity for %s', (css) => {
    const model = parseGradient(css)!
    expect(parseGradient(gradientCss(model))).toEqual(model)
  })
  it('preserves colors with CSS hue units when editing a stop', () => {
    const model = parseGradient('linear-gradient(hsl(-.5turn 100% 50%), hsl(200grad 100% 50%))')!
    expect(model.stops.map((s) => s.color)).toEqual(Array(2).fill({ r: 0, g: 255, b: 255, a: 1 }))
  })
  it('samples alpha-weighted colors when inserting, including outside the end stops', () => {
    const { stops } = parseGradient('linear-gradient(#ff000000 20%, #0000ff 80%)')!
    expect(insertStop(stops, 50, 2)[1]?.color).toEqual({ r: 0, g: 0, b: 255, a: 0.5 })
    expect(insertStop(stops, 90, 2)[2]?.color).toEqual(stops[1]?.color)
    expect(nextStopPosition(stops, 1)).toBe(50)
  })
  it.each([
    'linear-gradient(var(--accent), #fff)',
    'linear-gradient(to top right, #000, #fff)',
    'linear-gradient(#000, 40%, #fff)',
    'linear-gradient(#000 5px, #fff)',
    'linear-gradient(#000,#fff),url(bg.png)',
  ])('leaves custom CSS intact for the source editor: %s', (css) => {
    expect(parseGradient(css)).toBeNull()
  })
})
