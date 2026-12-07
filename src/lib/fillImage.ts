import type { StylePatch } from './frameBridge'
import { gradientCss, parseGradient } from './gradient'

export const FILL_IMAGE = '--doop-fill-image'
export const FILL_OPACITY = '--doop-fill-opacity'
const RENDERED_IMAGE = '--doop-rendered-fill-image'
const renderedImage = `var(${RENDERED_IMAGE})`

export function hasImageOpacity(background: string): boolean {
  return background.trim() === renderedImage
}

export function imagePaintPatch(source: string, alpha: number, property = 'background-image'): StylePatch {
  if (source === 'none' || alpha >= 1)
    return { [property]: source, [FILL_IMAGE]: null, [FILL_OPACITY]: null, [RENDERED_IMAGE]: null }

  const gradient = parseGradient(source)
  let image: string
  if (gradient) {
    image = gradientCss({
      ...gradient,
      stops: gradient.stops.map((stop) => ({ ...stop, color: { ...stop.color, a: stop.color.a * alpha } })),
    })
  } else if (alpha === 0) {
    image = 'linear-gradient(transparent, transparent)'
  } else if (CSS.supports('background-image', 'cross-fade(url("x") 50%, transparent)')) {
    image = `cross-fade(var(${FILL_IMAGE}) ${alpha * 100}%, transparent)`
  } else if (
    CSS.supports(
      'background-image',
      `-webkit-cross-fade(linear-gradient(transparent, transparent), ${source}, ${alpha})`,
    )
  ) {
    image = `-webkit-cross-fade(linear-gradient(transparent, transparent), var(${FILL_IMAGE}), ${alpha})`
  } else {
    image = `var(${FILL_IMAGE})`
  }
  return { [property]: renderedImage, [RENDERED_IMAGE]: image, [FILL_IMAGE]: source, [FILL_OPACITY]: String(alpha) }
}
