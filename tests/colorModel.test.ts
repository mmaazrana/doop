import { describe, expect, it } from 'vitest'

import { channelsFor, cssColor, fromChannels, parseColor, rgbToHsv, swatchValue } from '../src/lib/colorModel'
import { colorsIn } from '../src/lib/pageColors'

describe('parseColor', () => {
  it('reads hex in every length', () => {
    expect(parseColor('#2f2f2f')).toEqual({ r: 47, g: 47, b: 47, a: 1 })
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 })
    expect(parseColor('#0000ff80')).toEqual({ r: 0, g: 0, b: 255, a: 0.502 })
  })

  it('reads rgb and hsl in comma and space syntax', () => {
    expect(parseColor('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 })
    expect(parseColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 })
    expect(parseColor('hsl(0, 100%, 50%)')).toEqual({ r: 255, g: 0, b: 0, a: 1 })
  })

  it('reads transparent and refuses nonsense', () => {
    expect(parseColor('transparent')?.a).toBe(0)
    expect(parseColor('#12')).toBeNull()
    expect(parseColor('rgb(a, b, c)')).toBeNull()
  })
})

describe('HSB', () => {
  it('keeps the hue of a grey, so the hue slider stays put', () => {
    expect(rgbToHsv({ r: 47, g: 47, b: 47, a: 1 }, 210).h).toBe(210)
    expect(rgbToHsv({ r: 0, g: 0, b: 0, a: 1 }, 30).h).toBe(30)
  })
})

describe('notations', () => {
  const blue = { r: 1, g: 119, b: 211, a: 1 }

  it('converts between distinct HSL and HSB fields without changing color or alpha', () => {
    const teal = { r: 0, g: 128, b: 128, a: 0.5 }
    expect(channelsFor('hsb', teal, 0)).toEqual([180, 100, 50])
    expect(channelsFor('hsl', teal, 0)).toEqual([180, 100, 25])
    expect(fromChannels('hsb', [180, 100, 50], 0.5)).toEqual(teal)
    expect(fromChannels('hsl', [180, 100, 25], 0.5)).toEqual(teal)
  })

  it('writes CSS as hex when opaque and rgba when not', () => {
    expect(cssColor(blue)).toBe('#0177d3')
    expect(cssColor({ ...blue, a: 0.5 })).toBe('rgba(1, 119, 211, 0.5)')
    expect(swatchValue({ ...blue, a: 0.5 })).toBe('#0177d380')
  })
})

describe('page colours', () => {
  it('counts the colours frames are written with, most used first', () => {
    const colors = colorsIn([
      '<div style="color:#111111;background:rgb(255, 0, 0)"><p style="color:#111111">x</p></div>',
      '<style>a{color:#111}b{color:rgba(0,0,0,0)}c{color:#f008}</style>',
    ])
    expect(colors).toEqual(['#111111', '#ff0000', '#ff000088'])
  })
})
