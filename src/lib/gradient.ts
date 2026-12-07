import { toHex, parseColor, type Rgba } from './colorModel'

export type GradientKind = 'linear' | 'radial' | 'conic'
export interface GradientStop {
  id: number
  position: number
  color: Rgba
}
export interface Gradient {
  kind: GradientKind
  angle: number
  x: number
  y: number
  shape: 'ellipse' | 'circle'
  radius?: number
  repeating: boolean
  stops: GradientStop[]
}

export const percent = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10))
export const degrees = (n: number) => ((n % 360) + 360) % 360

const radialSvgStart = '<svg xmlns="http://www.w3.org/2000/svg" id="doop-radial"'
const radialUrlStart = 'url("data:image/svg+xml,' + encodeURIComponent(radialSvgStart)

export function isGradientPaint(css: string): boolean {
  return /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(css.trimStart()) || css.startsWith(radialUrlStart)
}

export function parseGradient(css: string): Gradient | null {
  if (css.startsWith(radialUrlStart)) {
    try {
      const svg = decodeURIComponent(css.slice('url("data:image/svg+xml,'.length, -2))
      const match =
        /data-angle="([\d.]+)" data-radius="([\d.]+)"><desc>((?:repeating-)?radial-gradient\([^<>]+\))<\/desc>/.exec(
          svg,
        )
      if (!match) return null
      const radial = parseGradient(match[3]!)
      const angle = Number(match[1])
      const radius = Number(match[2])
      if (!radial || !Number.isFinite(angle) || !Number.isFinite(radius) || radius <= 0 || radius > 200) return null
      return { ...radial, angle: degrees(angle), radius }
    } catch {
      return null
    }
  }
  const fn = /^(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i.exec(css.trim())
  if (!fn) return null
  const kind = fn[2]!.toLowerCase() as GradientKind
  const parts = fn[3]!.split(/,(?![^()]*\))/).map((part) => part.trim())
  const first = parts[0]!
  const model: Gradient = {
    kind,
    angle: kind === 'linear' ? 180 : kind === 'radial' ? 90 : 0,
    x: 50,
    y: 50,
    shape: 'ellipse',
    repeating: !!fn[1],
    stops: [],
  }
  const number = '(-?(?:\\d+\\.?\\d*|\\.\\d+))'
  const origin = '(?:at ' + number + '% ' + number + '%)'
  const heads = {
    linear: new RegExp('^' + number + 'deg$'),
    radial: new RegExp('^(?:(circle|ellipse)\\s*)?' + origin + '?$'),
    conic: new RegExp('^(?:from ' + number + 'deg\\s*)?' + origin + '?$'),
  }
  const directions: Record<string, number> = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }
  const head = heads[kind].exec(first)
  if (head && first) {
    if (kind === 'radial') model.shape = head[1] === 'circle' ? 'circle' : 'ellipse'
    else if (head[1]) model.angle = degrees(Number(head[1]))
    if (head[2]) {
      model.x = Number(head[2])
      model.y = Number(head[3])
      if ([model.x, model.y].some((n) => n < 0 || n > 100)) return null
    }
    parts.shift()
  } else if (kind === 'linear' && Object.hasOwn(directions, first)) {
    model.angle = directions[first]!
    parts.shift()
  }
  if (parts.length < 2) return null
  for (const [index, part] of parts.entries()) {
    const match = /^(#[a-f\d]{3,8}|rgba?\([^()]*\)|hsla?\([^()]*\)|[a-z]+)(?:\s+(-?(?:\d+\.?\d*|\.\d+))%)?$/i.exec(part)
    if (!match || /^(currentcolor|inherit|initial|unset|revert)$/i.test(match[1]!)) return null
    const color = parseColor(match[1])
    if (!color) return null
    const position = match[2] === undefined ? NaN : Number(match[2])
    if (position < 0 || position > 100) return null
    model.stops.push({ id: index, color, position })
  }
  // CSS distributes omitted stop positions between the adjacent explicit ones.
  const stops = model.stops
  if (Number.isNaN(stops[0]!.position)) stops[0]!.position = 0
  if (Number.isNaN(stops.at(-1)!.position)) stops.at(-1)!.position = 100
  let anchor = 0
  for (let i = 1; i < stops.length; i++) {
    const end = stops[i]!.position
    if (Number.isNaN(end)) continue
    const start = stops[anchor]!.position
    if (end < start) return null
    for (let j = anchor + 1; j < i; j++)
      stops[j]!.position = percent(start + ((end - start) * (j - anchor)) / (i - anchor))
    anchor = i
  }
  return model
}

export function stopList(stops: GradientStop[]): string {
  return stops
    .map(({ color, position }) => {
      const paint =
        color.a === 1 ? toHex(color) : `rgba(${color.r}, ${color.g}, ${color.b}, ${Number(color.a.toFixed(5))})`
      return `${paint} ${position}%`
    })
    .join(', ')
}

export function gradientCss(g: Gradient): string {
  const center = g.x === 50 && g.y === 50 ? '' : ` at ${g.x}% ${g.y}%`
  const geometry =
    g.kind === 'linear' ? `${g.angle}deg` : g.kind === 'radial' ? g.shape + center : `from ${g.angle}deg${center}`
  const css = `${g.repeating ? 'repeating-' : ''}${g.kind}-gradient(${geometry}, ${stopList(g.stops)})`
  if (g.kind !== 'radial' || g.radius === undefined) return css
  // CSS radial-gradient has no rotation parameter. SVG user space rotates in physical pixels on every aspect ratio.
  const first = g.stops[0]!.position
  const last = g.stops.at(-1)!.position
  const period = g.repeating ? last - first : 100
  const scale = g.shape === 'circle' ? 1 : 0.58
  const stopTag = (color: Rgba, offset: number) =>
    `<stop offset="${offset}%" stop-color="${toHex(color)}" stop-opacity="${color.a}"/>`
  let stops = g.stops.map((s) => stopTag(s.color, s.position)).join('')
  if (g.repeating && period > 0) {
    const phase = (period - (first % period)) % period
    const split = first + phase
    const seam = insertStop(g.stops, split, -1).find((s) => s.id === -1)!.color
    const tail = g.stops.filter((s) => s.position >= split)
    const head = g.stops.filter((s) => s.position <= split)
    stops =
      stopTag(seam, 0) +
      tail.map((s) => stopTag(s.color, ((s.position - split) * 100) / period)).join('') +
      head.map((s) => stopTag(s.color, ((s.position - split + period) * 100) / period)).join('') +
      stopTag(seam, 100)
  }
  const svg =
    radialSvgStart +
    ` data-angle="${g.angle}" data-radius="${g.radius}"><desc>${css}</desc>` +
    `<svg x="${g.x}%" y="${g.y}%" width="100%" height="100%" overflow="visible">` +
    `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${(g.radius * period) / 100}%"` +
    ` gradientTransform="rotate(${g.angle - 90}) scale(1 ${scale})" spreadMethod="${g.repeating ? 'repeat' : 'pad'}">${stops}</radialGradient>` +
    '<rect x="-100%" y="-100%" width="200%" height="200%" fill="url(#g)"/></svg></svg>'
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

export function insertStop(stops: GradientStop[], position: number, id: number): GradientStop[] {
  const right = stops.find((s) => s.position > position) ?? stops.at(-1)!
  const left = [...stops].reverse().find((s) => s.position <= position) ?? stops[0]!
  const fraction = right.position > left.position ? (position - left.position) / (right.position - left.position) : 0
  const a = left.color.a * (1 - fraction) + right.color.a * fraction
  const channel = (key: 'r' | 'g' | 'b') =>
    a === 0
      ? 0
      : Math.round((left.color[key] * left.color.a * (1 - fraction) + right.color[key] * right.color.a * fraction) / a)
  return [...stops, { id, position, color: { r: channel('r'), g: channel('g'), b: channel('b'), a } }].sort(
    (a, b) => a.position - b.position,
  )
}

export function nextStopPosition(stops: GradientStop[], selected: number): number {
  const index = stops.findIndex((s) => s.id === selected)
  const interval = Math.max(0, Math.min(index, stops.length - 2))
  const left = stops[interval]!
  const right = stops[interval + 1]!
  if (right.position > left.position) return percent((left.position + right.position) / 2)
  const anchors = [0, ...stops.map((s) => s.position), 100]
  let gap = 0,
    midpoint = 50
  for (let i = 1; i < anchors.length; i++) {
    const width = anchors[i]! - anchors[i - 1]!
    if (width > gap) {
      gap = width
      midpoint = (anchors[i]! + anchors[i - 1]!) / 2
    }
  }
  return percent(midpoint)
}
