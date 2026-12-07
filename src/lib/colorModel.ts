/**
 * Colour maths for the colour picker: one colour as RGBA, read from any CSS
 * colour the editor meets and shown in the notations Figma's picker offers
 * (Hex, RGB, CSS, HSL, HSB). Pure, except `parseColor`'s last resort, which
 * asks the browser to read what the plain forms do not cover (oklch, named
 * colours).
 */

/** Channels 0-255, alpha 0-1. */
export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

/** Hue 0-360, saturation and brightness 0-1, as the picker's area and hue slider hold them. */
export interface Hsva {
  h: number
  s: number
  v: number
  a: number
}

export const COLOR_MODELS = ['hex', 'rgb', 'css', 'hsl', 'hsb'] as const
export type ColorModel = (typeof COLOR_MODELS)[number]

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const round = (n: number, places = 0) => Number(n.toFixed(places))

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, with or without the hash. */
export function parseHex(input: string): Rgba | null {
  const hex = input.trim().replace(/^#/, '').toLowerCase()
  if (!/^([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(hex)) return null
  const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex
  const at = (i: number) => parseInt(full.slice(i, i + 2), 16)
  return { r: at(0), g: at(2), b: at(4), a: full.length === 8 ? round(at(6) / 255, 3) : 1 }
}

function channel(part: string, scale: number): number {
  return part.endsWith('%') ? (parseFloat(part) / 100) * scale : parseFloat(part)
}

/** Hex, `rgb()` / `rgba()` and `hsl()` / `hsla()` in comma or space syntax,
 *  `transparent`, and through the browser any other CSS colour. */
export function parseColor(input: string | null | undefined): Rgba | null {
  if (!input) return null
  const text = input.trim().toLowerCase()
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }
  if (text.startsWith('#')) return parseHex(text)
  const fn = /^(rgba?|hsla?)\(\s*([^)]*)\)$/.exec(text)
  if (fn) {
    const parts = fn[2]!.split(/[\s,/]+/).filter(Boolean)
    if (parts.length < 3 || parts.length > 4) return null
    const alpha = parts[3] === undefined ? 1 : clamp(channel(parts[3], 1), 0, 1)
    if (parts.some((p) => Number.isNaN(parseFloat(p)))) return null
    if (fn[1]!.startsWith('rgb')) {
      const [r, g, b] = parts.slice(0, 3).map((p) => clamp(Math.round(channel(p, 255)), 0, 255)) as [
        number,
        number,
        number,
      ]
      return { r, g, b, a: alpha }
    }
    const h = parseFloat(parts[0]!)
    const s = clamp(parseFloat(parts[1]!) / 100, 0, 1)
    const l = clamp(parseFloat(parts[2]!) / 100, 0, 1)
    return { ...hslToRgb(h, s, l), a: alpha }
  }
  return browserColor(text)
}

/* The browser's own reading of a colour it knows and the forms above do not. */
function browserColor(text: string): Rgba | null {
  if (typeof document === 'undefined') return null
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#010203'
  ctx.fillStyle = text
  const read = String(ctx.fillStyle)
  if (read === '#010203' && text !== '#010203') return null
  return read.startsWith('#') ? parseHex(read) : parseColor(read)
}

const hex2 = (n: number) =>
  Math.round(clamp(n, 0, 255))
    .toString(16)
    .padStart(2, '0')

/** `#rrggbb`, lower case; the alpha is left out. */
export function toHex({ r, g, b }: Pick<Rgba, 'r' | 'g' | 'b'>): string {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`
}

export function hsvToRgb({ h, s, v, a }: Hsva): Rgba {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return v - v * s * clamp(Math.min(k, 4 - k), 0, 1)
  }
  return { r: Math.round(f(5) * 255), g: Math.round(f(3) * 255), b: Math.round(f(1) * 255), a }
}

/** HSB from RGB; a grey (no saturation) or black (no brightness) has no hue
 *  of its own, so `keepHue` is kept, as the picker's hue slider stays put. */
export function rgbToHsv({ r, g, b, a }: Rgba, keepHue = 0): Hsva {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const d = max - Math.min(rn, gn, bn)
  let h = keepHue
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6)
    else if (max === gn) h = 60 * ((bn - rn) / d + 2)
    else h = 60 * ((rn - gn) / d + 4)
    if (h < 0) h += 360
  }
  const s = max === 0 ? 0 : d / max
  return { h: max === 0 || d === 0 ? keepHue : h, s, v: max, a }
}

export function hslToRgb(h: number, s: number, l: number): Pick<Rgba, 'r' | 'g' | 'b'> {
  const k = (n: number) => (n + h / 30) % 12
  const q = s * Math.min(l, 1 - l)
  const f = (n: number) => l - q * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255) }
}

export function rgbToHsl({ r, g, b }: Pick<Rgba, 'r' | 'g' | 'b'>): { h: number; s: number; l: number } {
  const { h, s: sv, v } = rgbToHsv({ r, g, b, a: 1 })
  const l = v * (1 - sv / 2)
  const s = l === 0 || l === 1 ? 0 : (v - l) / Math.min(l, 1 - l)
  return { h, s, l }
}

/** The fields a notation shows, rounded as Figma shows them. */
export function channelsFor(model: Exclude<ColorModel, 'hex' | 'css'>, color: Rgba, hue: number): number[] {
  if (model === 'rgb') return [color.r, color.g, color.b]
  if (model === 'hsl') {
    const { h, s, l } = rgbToHsl(color)
    return [Math.round(s === 0 ? hue : h), Math.round(s * 100), Math.round(l * 100)]
  }
  const { h, s, v } = rgbToHsv(color, hue)
  return [Math.round(h), Math.round(s * 100), Math.round(v * 100)]
}

/** Each field's range in a notation. */
export const CHANNEL_MAX: Record<Exclude<ColorModel, 'hex' | 'css'>, [number, number, number]> = {
  rgb: [255, 255, 255],
  hsl: [360, 100, 100],
  hsb: [360, 100, 100],
}

/** A colour from a notation's fields, as `channelsFor` lists them. */
export function fromChannels(model: Exclude<ColorModel, 'hex' | 'css'>, values: number[], a: number): Rgba {
  const [x = 0, y = 0, z = 0] = values.map((n, i) => clamp(n, 0, CHANNEL_MAX[model][i]!))
  if (model === 'rgb') return { r: Math.round(x), g: Math.round(y), b: Math.round(z), a }
  if (model === 'hsl') return { ...hslToRgb(x, y / 100, z / 100), a }
  return hsvToRgb({ h: x, s: y / 100, v: z / 100, a })
}

/** The CSS notation: `rgba()` while translucent, hex otherwise. */
export function cssColor(color: Rgba): string {
  return color.a < 1 ? `rgba(${color.r}, ${color.g}, ${color.b}, ${round(color.a, 2)})` : toHex(color)
}

/** A colour a list of swatches can show and pick: hex, plus alpha when it has one. */
export function swatchValue(color: Rgba): string {
  return color.a < 1 ? `${toHex(color)}${hex2(color.a * 255)}` : toHex(color)
}
