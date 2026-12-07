import { relativeLuminance } from '../../../shared/pageBackground'
import { parseColor, toHex } from '@/lib/colorModel'
import { cn } from '@/lib/utils'

const checker = 'conic-gradient(#d4d4d4 25%, white 0 50%, #d4d4d4 0 75%, white 0)'

export function ColorSwatch({
  color,
  image,
  opacity,
  className,
}: {
  color?: string
  image?: string
  opacity?: number
  className?: string
}) {
  const rgba = image ? null : parseColor(color)
  const luminance = rgba?.a === 1 ? relativeLuminance(toHex(rgba)) : null
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block rounded-tag',
        luminance !== null && luminance < 0.04 && 'dark:inset-ring dark:inset-ring-white/15',
        luminance !== null && luminance > 0.63 && 'light:inset-ring light:inset-ring-black/15',
        className,
      )}
      style={
        image
          ? { backgroundImage: checker, backgroundSize: '6px 6px' }
          : rgba?.a === 1
            ? { backgroundColor: color }
            : {
                backgroundImage: `linear-gradient(${color || 'transparent'}, ${color || 'transparent'}), ${checker}`,
                backgroundSize: 'auto, 6px 6px',
              }
      }
    >
      {image && (
        <span
          className="block size-full rounded-[inherit]"
          style={{ backgroundImage: image, backgroundSize: 'cover', opacity }}
        />
      )}
    </span>
  )
}
