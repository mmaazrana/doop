import { useState, type ReactNode } from 'react'
import { isGradientPaint } from '@/lib/gradient'
import { useT } from '@/lib/i18n'
import { GradientEditor, type StopColorPickerComponent } from './gradient-editor'
import { cn } from '@/lib/utils'
import { BlendIcon, ImageIcon } from './icons'
import { PickerPanel, NativePickerSelect, PickerTab, PickerTabList, PickerTabs } from './picker-controls'

export interface FillPaint {
  background: string
  source?: string
  blend: string
  imageEditor: ReactNode
  onBackground: (css: string) => void
  gesture?: { onStart: () => void; onEnd: (cancel: boolean) => void } | null
  onBlend: (mode: string) => void
}

const BLENDS = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const
type Kind = 'solid' | 'gradient' | 'image'

function kindOf(background: string): Kind {
  if (isGradientPaint(background)) return 'gradient'
  return background && background !== 'none' ? 'image' : 'solid'
}

export function FillPaintEditor({
  paint,
  color,
  children,
  StopColorPicker,
}: {
  paint: FillPaint
  color: string | null
  StopColorPicker: StopColorPickerComponent
  children: ReactNode
}) {
  const t = useT()
  const actual = kindOf(paint.background)
  const [seen, setSeen] = useState(actual)
  const [kind, setKind] = useState(actual)
  if (actual !== seen) {
    setSeen(actual)
    setKind(actual)
  }
  function choose(next: Kind) {
    setKind(next)
    if (next === 'solid' && actual !== 'solid') paint.onBackground('none')
    if (next === 'gradient' && actual !== 'gradient')
      paint.onBackground(
        `linear-gradient(90deg, ${color ?? '#000000'}, ${color?.toLowerCase() === '#ffffff' ? '#000000' : '#ffffff'})`,
      )
  }
  return (
    <PickerTabs value={kind} activationMode="manual" onValueChange={(value) => choose(value as Kind)}>
      <div className="flex items-center justify-between border-b border-line-soft px-2 py-2">
        <PickerTabList aria-label={t('colorPicker.fillType')}>
          {(['solid', 'gradient', 'image'] as const).map((item) => {
            const label = item === 'image' ? t('inspector.image') : t(`colorPicker.${item}`)
            return (
              <PickerTab key={item} value={item} aria-label={label} title={label} className="w-8 px-0">
                {item === 'image' ? (
                  <ImageIcon size="rail" />
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'size-3.5 rounded-[3px] border border-current',
                      item === 'solid' ? 'bg-current' : 'bg-linear-to-br from-current to-transparent',
                    )}
                  />
                )}
              </PickerTab>
            )
          })}
        </PickerTabList>
        <NativePickerSelect
          label={t('colorPicker.blend')}
          value={paint.blend}
          options={BLENDS}
          labelFor={(mode) => t(`colorPicker.blend-${mode}`)}
          onChange={paint.onBlend}
          icon={<BlendIcon size="rail" />}
        />
      </div>
      <PickerPanel value="solid">{children}</PickerPanel>
      <PickerPanel value="image">{paint.imageEditor}</PickerPanel>
      <PickerPanel value="gradient">
        <GradientEditor
          css={paint.source || paint.background}
          preview={paint.background}
          onChange={paint.onBackground}
          gesture={paint.gesture}
          StopColorPicker={StopColorPicker}
        />
      </PickerPanel>
    </PickerTabs>
  )
}
