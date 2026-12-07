export interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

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
    const hue = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/.exec(parts[0]!)
    if (!hue) return null
    const toDegrees: Record<string, number> = { deg: 1, grad: 0.9, rad: 180 / Math.PI, turn: 360 }
    const h = (((Number(hue[1]) * toDegrees[hue[2] ?? 'deg']!) % 360) + 360) % 360
    const s = clamp(parseFloat(parts[1]!) / 100, 0, 1)
    const l = clamp(parseFloat(parts[2]!) / 100, 0, 1)
    return { ...hslToRgb(h, s, l), a: alpha }
  }
  return browserColor(text)
}

function browserColor(text: string): Rgba | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#010203'
  ctx.fillStyle = text
  const read = String(ctx.fillStyle)
  if (read === '#010203') {
    ctx.fillStyle = '#ffffff'
    ctx.fillStyle = text
    if (ctx.fillStyle !== read) return null
  }
  if (read.startsWith('#')) return parseHex(read)
  if (/^rgba?\(/.test(read)) return parseColor(read)
  ctx.fillRect(0, 0, 1, 1)
  const pixel = ctx.getImageData(0, 0, 1, 1).data
  return { r: pixel[0]!, g: pixel[1]!, b: pixel[2]!, a: pixel[3]! / 255 }
}

const hex2 = (n: number) =>
  Math.round(clamp(n, 0, 255))
    .toString(16)
    .padStart(2, '0')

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

export function channelsFor(model: Exclude<ColorModel, 'hex' | 'css'>, color: Rgba, hue: number): number[] {
  if (model === 'rgb') return [color.r, color.g, color.b]
  if (model === 'hsl') {
    const { h, s, l } = rgbToHsl(color)
    return [Math.round(s === 0 ? hue : h), Math.round(s * 100), Math.round(l * 100)]
  }
  const { h, s, v } = rgbToHsv(color, hue)
  return [Math.round(h), Math.round(s * 100), Math.round(v * 100)]
}

export const CHANNEL_MAX: Record<Exclude<ColorModel, 'hex' | 'css'>, [number, number, number]> = {
  rgb: [255, 255, 255],
  hsl: [360, 100, 100],
  hsb: [360, 100, 100],
}

export function fromChannels(model: Exclude<ColorModel, 'hex' | 'css'>, values: number[], a: number): Rgba {
  const [x = 0, y = 0, z = 0] = values.map((n, i) => clamp(n, 0, CHANNEL_MAX[model][i]!))
  if (model === 'rgb') return { r: Math.round(x), g: Math.round(y), b: Math.round(z), a }
  if (model === 'hsl') return { ...hslToRgb(x, y / 100, z / 100), a }
  return hsvToRgb({ h: x, s: y / 100, v: z / 100, a })
}

export function cssColor(color: Rgba): string {
  return color.a < 1 ? `rgba(${color.r}, ${color.g}, ${color.b}, ${round(color.a, 2)})` : toHex(color)
}

export function swatchValue(color: Rgba): string {
  return color.a < 1 ? `${toHex(color)}${hex2(color.a * 255)}` : toHex(color)
}
