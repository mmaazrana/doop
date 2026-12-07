import {
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

import { cn } from '@/lib/utils'
import { useT } from '@/lib/i18n'
import {
  CHANNEL_MAX,
  COLOR_MODELS,
  channelsFor,
  cssColor,
  fromChannels,
  hsvToRgb,
  parseColor,
  rgbToHsv,
  toHex,
  type ColorModel,
  type Hsva,
  type Rgba,
} from '@/lib/colorModel'
import { pageColors } from '@/lib/pageColors'
import {
  isTokenName,
  nextTokenName,
  normalizeTokenName,
  resolveToken,
  sortTokens,
  tokenLabel,
  type DesignToken,
} from '../../../shared/designTokens'
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  EyedropperIcon,
  GridIcon,
  ListIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from './icons'

/* The colour picker, as Figma's: a Custom tab (saturation and brightness
   area, hue and opacity sliders, the eyedropper, the value in a chosen
   notation, the page's colours) and a Libraries tab (the canvas's colour
   tokens, searchable, as a list or a grid). Drags report `start`, `move`
   and `end`, so the field can preview them as one gesture and save once;
   anything else (a typed value, a swatch, a key) is a `commit`. */

export type ColorPhase = 'start' | 'move' | 'end' | 'commit'
export type ColorPickerTab = 'custom' | 'libraries'

/** The colour tokens a field can bind, and how it binds or makes one. */
export interface ColorLibrary {
  tokens: readonly DesignToken[]
  /** the frame's theme: swatches show the token as that theme resolves it */
  theme?: string
  /** the token the field is bound to now */
  bound?: string
  onPick: (name: string) => void
  /** makes a colour token and binds the field to it */
  onCreate?: (name: string, value: string) => Promise<void>
}

const CHECKER: CSSProperties = {
  backgroundImage: 'conic-gradient(#d4d4d4 25%, #fff 0 50%, #d4d4d4 0 75%, #fff 0)',
  backgroundSize: '8px 8px',
}

const MODEL_KEY = 'doop:color-model'
const VIEW_KEY = 'doop:color-library-view'

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
  } catch {
    return fallback
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private mode: the choice just doesn't stick */
  }
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

type EyeDropperCtor = new () => { open(): Promise<{ sRGBHex: string }> }
const eyeDropper = () => (window as { EyeDropper?: EyeDropperCtor }).EyeDropper

export function ColorPicker({
  value,
  alpha,
  library,
  tab,
  onTabChange,
  onChange,
  onClose,
}: {
  /** `#rrggbb`, or null for none (the picker starts from white) */
  value: string | null
  /** given, the picker edits opacity too */
  alpha?: number
  library?: ColorLibrary
  tab: ColorPickerTab
  onTabChange: (tab: ColorPickerTab) => void
  onChange: (next: { hex: string; alpha: number }, phase: ColorPhase) => void
  onClose: () => void
}) {
  const t = useT()
  const [creating, setCreating] = useState(false)
  const shown = tab === 'libraries' && library ? 'libraries' : 'custom'
  return (
    <div className="flex w-full flex-col" aria-label={t('colorPicker.dialog')}>
      <div className="flex h-11 items-center gap-1 border-b border-line-soft px-2">
        {creating ? (
          <span className="pl-1.5 text-label font-medium text-ink">{t('colorPicker.newToken')}</span>
        ) : (
          <div role="tablist" className="flex gap-0.5 rounded-[10px] bg-well p-0.5">
            {(['custom', 'libraries'] as const)
              .filter((id) => id === 'custom' || library)
              .map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={shown === id}
                  onClick={() => onTabChange(id)}
                  className={cn(
                    'h-6 rounded-[8px] px-2.5 text-label text-ink-faint transition-colors hover:text-ink',
                    shown === id && 'bg-surface font-medium text-ink shadow-ring dark:bg-paper-deep dark:shadow-none',
                  )}
                >
                  {t(`colorPicker.${id}`)}
                </button>
              ))}
          </div>
        )}
        <span className="flex-1" />
        {library?.onCreate && !creating && (
          <IconBtn label={t('colorPicker.createToken')} onClick={() => setCreating(true)}>
            <PlusIcon size="rail" />
          </IconBtn>
        )}
        {creating ? (
          <IconBtn label={t('colorPicker.back')} onClick={() => setCreating(false)}>
            <ArrowLeftIcon size="rail" />
          </IconBtn>
        ) : (
          <IconBtn label={t('colorPicker.close')} onClick={onClose}>
            <XIcon size="rail" />
          </IconBtn>
        )}
      </div>
      {creating && library?.onCreate ? (
        <CreateToken
          library={library}
          color={cssColor({ ...(parseColor(value) ?? { r: 255, g: 255, b: 255, a: 1 }), a: alpha ?? 1 })}
          onDone={() => setCreating(false)}
        />
      ) : shown === 'libraries' && library ? (
        <LibraryTab library={library} />
      ) : (
        <CustomTab value={value} alpha={alpha} library={library} onChange={onChange} />
      )}
    </div>
  )
}

function IconBtn({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string
  onClick: () => void
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'grid size-7 flex-none place-items-center rounded-[7px] text-ink-soft hover:bg-paper-deep hover:text-ink',
        pressed && 'bg-paper-deep text-ink',
      )}
    >
      {children}
    </button>
  )
}

/* ---------------------------------------------------------------- Custom */

function fromProps(value: string | null, alpha: number | undefined, hue: number): Hsva {
  const rgb = parseColor(value) ?? { r: 255, g: 255, b: 255, a: 1 }
  return rgbToHsv({ ...rgb, a: alpha ?? 1 }, hue)
}

function CustomTab({
  value,
  alpha,
  library,
  onChange,
}: {
  value: string | null
  alpha?: number
  library?: ColorLibrary
  onChange: (next: { hex: string; alpha: number }, phase: ColorPhase) => void
}) {
  const t = useT()
  const [hsv, setHsv] = useState(() => fromProps(value, alpha, 0))
  const [dragging, setDragging] = useState(false)
  const incoming = `${value}|${alpha}`
  const [seen, setSeen] = useState(incoming)
  /* a new value from outside (an undo, a teammate) moves the picker, unless
     it is the one this picker just sent, which would lose the hue of a grey */
  if (seen !== incoming) {
    setSeen(incoming)
    if (!dragging) {
      const next = fromProps(value, alpha, hsv.h)
      const same = toHex(hsvToRgb(next)) === toHex(hsvToRgb(hsv)) && Math.abs(next.a - hsv.a) < 0.005
      if (!same) setHsv(next)
    }
  }

  const rgb = hsvToRgb(hsv)
  function emit(next: Hsva, phase: ColorPhase) {
    setHsv(next)
    const color = hsvToRgb(next)
    onChange({ hex: toHex(color), alpha: Math.round(next.a * 100) / 100 }, phase)
  }
  function emitRgba(color: Rgba, phase: ColorPhase = 'commit') {
    emit(rgbToHsv(color, hsv.h), phase)
  }
  const drag = {
    start: (next: Hsva) => {
      setDragging(true)
      emit(next, 'start')
    },
    move: (next: Hsva) => emit(next, 'move'),
    end: () => {
      setDragging(false)
      onChange({ hex: toHex(hsvToRgb(hsv)), alpha: Math.round(hsv.a * 100) / 100 }, 'end')
    },
  }
  const Dropper = eyeDropper()
  const hueColor = toHex(hsvToRgb({ h: hsv.h, s: 1, v: 1, a: 1 }))

  return (
    <div className="flex flex-col">
      <div className="px-3 pt-3">
        <Area hsv={hsv} hueColor={hueColor} drag={drag} onKey={(next) => emit(next, 'commit')} />
      </div>
      <div className="flex items-center gap-2 px-3 pt-3">
        {Dropper && (
          <IconBtn
            label={t('colorPicker.eyedropper')}
            onClick={() => {
              new Dropper()
                .open()
                .then(({ sRGBHex }) => {
                  const picked = parseColor(sRGBHex)
                  if (picked) emitRgba({ ...picked, a: hsv.a })
                })
                .catch(() => {
                  /* Esc closes the eyedropper: nothing picked */
                })
            }}
          >
            <EyedropperIcon size="rail" />
          </IconBtn>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <Slider
            label={t('colorPicker.hue')}
            value={hsv.h / 360}
            valueText={`${Math.round(hsv.h)}°`}
            track={{
              backgroundImage:
                'linear-gradient(to right, #f00 0%, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00 100%)',
            }}
            thumb={hueColor}
            step={1 / 360}
            onStart={(f) => drag.start({ ...hsv, h: f * 360 })}
            onMove={(f) => drag.move({ ...hsv, h: f * 360 })}
            onEnd={drag.end}
            onKey={(f) => emit({ ...hsv, h: f * 360 }, 'commit')}
          />
          {alpha !== undefined && (
            <Slider
              label={t('colorPicker.opacity')}
              value={hsv.a}
              valueText={`${Math.round(hsv.a * 100)}%`}
              track={{
                ...CHECKER,
                backgroundImage: `linear-gradient(to right, transparent, ${toHex(rgb)}), ${CHECKER.backgroundImage}`,
                backgroundSize: `100% 100%, ${CHECKER.backgroundSize}`,
              }}
              thumb={cssColor(rgb)}
              step={0.01}
              onStart={(f) => drag.start({ ...hsv, a: f })}
              onMove={(f) => drag.move({ ...hsv, a: f })}
              onEnd={drag.end}
              onKey={(f) => emit({ ...hsv, a: f }, 'commit')}
            />
          )}
        </div>
      </div>
      <ValueRow color={rgb} hue={hsv.h} withAlpha={alpha !== undefined} onCommit={emitRgba} />
      <Swatches library={library} onPick={(color) => emitRgba(alpha === undefined ? { ...color, a: 1 } : color)} />
    </div>
  )
}

interface Drag {
  start: (next: Hsva) => void
  move: (next: Hsva) => void
  end: () => void
}

/** Pointer-captured dragging over a box, reported as fractions of it. */
function usePointerDrag(
  onStart: (x: number, y: number) => void,
  onMove: (x: number, y: number) => void,
  onEnd: () => void,
) {
  const box = useRef<HTMLDivElement>(null)
  const active = useRef(false)
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)] as const
  }
  return {
    ref: box,
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return
      e.preventDefault()
      e.currentTarget.focus()
      e.currentTarget.setPointerCapture(e.pointerId)
      active.current = true
      onStart(...at(e))
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      if (active.current) onMove(...at(e))
    },
    onPointerUp: () => {
      if (!active.current) return
      active.current = false
      onEnd()
    },
    onLostPointerCapture: () => {
      if (!active.current) return
      active.current = false
      onEnd()
    },
  }
}

/** Arrow keys step a value; Shift steps ten times as far. */
function arrowStep(e: KeyboardEvent, step: number): [number, number] | null {
  const by = e.shiftKey ? step * 10 : step
  const map: Record<string, [number, number]> = {
    ArrowLeft: [-by, 0],
    ArrowRight: [by, 0],
    ArrowUp: [0, by],
    ArrowDown: [0, -by],
  }
  return map[e.key] ?? null
}

function Area({
  hsv,
  hueColor,
  drag,
  onKey,
}: {
  hsv: Hsva
  hueColor: string
  drag: Drag
  onKey: (next: Hsva) => void
}) {
  const t = useT()
  const pointer = usePointerDrag(
    (x, y) => drag.start({ ...hsv, s: x, v: 1 - y }),
    (x, y) => drag.move({ ...hsv, s: x, v: 1 - y }),
    drag.end,
  )
  return (
    <div
      {...pointer}
      role="slider"
      tabIndex={0}
      aria-label={t('colorPicker.area')}
      aria-valuetext={t('colorPicker.areaValue', { s: Math.round(hsv.s * 100), b: Math.round(hsv.v * 100) })}
      aria-valuenow={Math.round(hsv.s * 100)}
      onKeyDown={(e) => {
        const step = arrowStep(e, 0.01)
        if (!step) return
        e.preventDefault()
        onKey({ ...hsv, s: clamp01(hsv.s + step[0]), v: clamp01(hsv.v + step[1]) })
      }}
      className="relative aspect-square w-full cursor-crosshair touch-none rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-brand"
      style={{
        backgroundColor: hueColor,
        backgroundImage: 'linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)',
      }}
    >
      <span className="pointer-events-none absolute inset-0 rounded-[6px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]" />
      <Thumb
        className="size-4"
        color={toHex(hsvToRgb({ ...hsv, a: 1 }))}
        style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
      />
    </div>
  )
}

function Thumb({ color, className, style }: { color: string; className?: string; style: CSSProperties }) {
  return (
    <span
      className={cn(
        'pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_0_1px_rgba(0,0,0,0.18),0_1px_3px_rgba(0,0,0,0.3)]',
        className,
      )}
      style={{ backgroundColor: color, ...style }}
    />
  )
}

function Slider({
  label,
  value,
  valueText,
  track,
  thumb,
  step,
  onStart,
  onMove,
  onEnd,
  onKey,
}: {
  label: string
  value: number
  valueText: string
  track: CSSProperties
  thumb: string
  step: number
  onStart: (f: number) => void
  onMove: (f: number) => void
  onEnd: () => void
  onKey: (f: number) => void
}) {
  const pointer = usePointerDrag(
    (x) => onStart(x),
    (x) => onMove(x),
    onEnd,
  )
  return (
    <div
      {...pointer}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={valueText}
      onKeyDown={(e) => {
        const by = arrowStep(e, step)
        if (!by) return
        e.preventDefault()
        onKey(clamp01(value + by[0] + by[1]))
      }}
      className="relative h-3 cursor-pointer touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand"
      style={track}
    >
      <span className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.08)]" />
      {/* the thumb stays inside the track at both ends, as Figma's does */}
      <span className="absolute inset-y-0 right-1.5 left-1.5">
        <Thumb className="top-1/2 size-3.5" color={thumb} style={{ left: `${value * 100}%` }} />
      </span>
    </div>
  )
}

const fieldCls =
  'h-7 min-w-0 rounded-[7px] bg-sub px-2 font-mono text-[11px] text-ink outline-none focus:bg-surface focus:shadow-elevation-1-focus'

/** One text field that commits on Enter or blur and takes a new value from outside while untouched. */
function DraftInput({
  value,
  label,
  className,
  onCommit,
}: {
  value: string
  label: string
  className?: string
  onCommit: (text: string) => boolean
}) {
  const [draft, setDraft] = useState(value)
  const [typed, setTyped] = useState(false)
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    if (!typed) setDraft(value)
  }
  function commit() {
    if (typed && !onCommit(draft)) setDraft(value)
    setTyped(false)
  }
  return (
    <input
      aria-label={label}
      className={cn(fieldCls, className)}
      value={draft}
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setTyped(true)
        setDraft(e.target.value)
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        else if (e.key === 'Escape') {
          setTyped(false)
          setDraft(value)
        }
      }}
    />
  )
}

const CHANNEL_LABELS = {
  rgb: ['colorPicker.red', 'colorPicker.green', 'colorPicker.blue'],
  hsl: ['colorPicker.hue', 'colorPicker.saturation', 'colorPicker.lightness'],
  hsb: ['colorPicker.hue', 'colorPicker.saturation', 'colorPicker.brightness'],
} as const

function ValueRow({
  color,
  hue,
  withAlpha,
  onCommit,
}: {
  color: Rgba
  hue: number
  withAlpha: boolean
  onCommit: (color: Rgba) => void
}) {
  const t = useT()
  const [model, setModel] = useState<ColorModel>(() => stored(MODEL_KEY, COLOR_MODELS, 'hex'))
  const number = (text: string) => {
    const n = Number(text.replace('%', '').trim())
    return text.trim() !== '' && Number.isFinite(n) ? n : null
  }
  return (
    <div className="flex items-center gap-1.5 px-3 pt-3 pb-3">
      <span className="relative flex-none">
        <select
          aria-label={t('colorPicker.model')}
          className="h-7 w-[62px] appearance-none rounded-[7px] bg-transparent pr-5 pl-2 text-label text-ink shadow-ring outline-none"
          value={model}
          onChange={(e) => {
            const next = e.target.value as ColorModel
            setModel(next)
            remember(MODEL_KEY, next)
          }}
        >
          {COLOR_MODELS.map((m) => (
            <option key={m} value={m}>
              {t(`colorPicker.${m}`)}
            </option>
          ))}
        </select>
        <ChevronDownIcon
          size={10}
          className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-ink-faint"
        />
      </span>
      <div className="flex min-w-0 flex-1 gap-px overflow-hidden rounded-[7px]">
        {model === 'hex' && (
          <DraftInput
            label={t('colorPicker.hex')}
            className="flex-1 rounded-none uppercase"
            value={toHex(color).slice(1)}
            onCommit={(text) => {
              const next = parseColor(`#${text.trim().replace(/^#/, '')}`)
              if (!next) return false
              onCommit({ ...next, a: text.trim().replace(/^#/, '').length > 6 ? next.a : color.a })
              return true
            }}
          />
        )}
        {model === 'css' && (
          <DraftInput
            label={t('colorPicker.css')}
            className="flex-1 rounded-none"
            value={cssColor(color)}
            onCommit={(text) => {
              const next = parseColor(text)
              if (!next) return false
              onCommit(withAlpha ? next : { ...next, a: 1 })
              return true
            }}
          />
        )}
        {model !== 'hex' &&
          model !== 'css' &&
          channelsFor(model, color, hue).map((n, i, all) => (
            <DraftInput
              key={`${model}-${i}`}
              label={t(CHANNEL_LABELS[model][i]!)}
              className="w-0 flex-1 rounded-none px-1 text-center"
              value={String(n)}
              onCommit={(text) => {
                const v = number(text)
                if (v === null) return false
                const values = all.slice()
                values[i] = Math.min(CHANNEL_MAX[model][i]!, Math.max(0, v))
                onCommit(fromChannels(model, values, color.a))
                return true
              }}
            />
          ))}
        {withAlpha && model !== 'css' && (
          <DraftInput
            label={t('colorPicker.opacity')}
            className="w-[46px] flex-none rounded-none px-1.5 text-right"
            value={`${Math.round(color.a * 100)}%`}
            onCommit={(text) => {
              const v = number(text)
              if (v === null) return false
              onCommit({ ...color, a: clamp01(v / 100) })
              return true
            }}
          />
        )}
      </div>
    </div>
  )
}

function Swatches({ library, onPick }: { library?: ColorLibrary; onPick: (color: Rgba) => void }) {
  const t = useT()
  const [source, setSource] = useState<'page' | 'tokens'>('page')
  /* read once per open: a page's source is only scanned while the picker shows */
  const [page] = useState(() => pageColors())
  const tokens = library ? sortTokens(library.tokens.filter((token) => token.type === 'color')) : []
  const colors =
    source === 'tokens' && library
      ? tokens.map((token) => ({
          key: token.name,
          label: tokenLabel(token.name),
          css: resolveToken(library.tokens, token.name, library.theme) ?? 'transparent',
          pick: () => library.onPick(token.name),
        }))
      : page.map((css) => ({ key: css, label: css.toUpperCase(), css, pick: () => onPick(parseColor(css)!) }))
  return (
    <div className="border-t border-line-soft px-3 pt-2.5 pb-3">
      <span className="relative block">
        <select
          aria-label={t('colorPicker.swatchSource')}
          className="h-7 w-full appearance-none rounded-[7px] bg-transparent px-2 text-label text-ink shadow-ring outline-none"
          value={source}
          onChange={(e) => setSource(e.target.value as 'page' | 'tokens')}
        >
          <option value="page">{t('colorPicker.onThisPage')}</option>
          {library && <option value="tokens">{t('colorPicker.tokens')}</option>}
        </select>
        <ChevronDownIcon
          size={10}
          className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-ink-faint"
        />
      </span>
      {colors.length === 0 ? (
        <p className="pt-2.5 text-caption text-ink-faint">
          {source === 'tokens' ? t('colorPicker.noTokens') : t('colorPicker.noPageColors')}
        </p>
      ) : (
        <div className="grid max-h-[104px] grid-cols-8 gap-1.5 overflow-y-auto pt-2.5">
          {colors.map((c) => (
            <SwatchButton key={c.key} label={c.label} css={c.css} onClick={c.pick} />
          ))}
        </div>
      )}
    </div>
  )
}

function SwatchButton({
  label,
  css,
  onClick,
  selected,
}: {
  label: string
  css: string
  onClick: () => void
  selected?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'relative aspect-square w-full overflow-hidden rounded-[5px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] outline-none hover:ring-2 hover:ring-line focus-visible:ring-2 focus-visible:ring-brand',
        selected && 'ring-2 ring-brand',
      )}
      style={CHECKER}
    >
      <span className="absolute inset-0" style={{ background: css }} />
    </button>
  )
}

/* ------------------------------------------------------------- Libraries */

/** Token groups by the first word of the name (`brand-500` under `brand`),
 *  as Figma groups variables by their path; a word only one token has is no group. */
function groupTokens(tokens: readonly DesignToken[]): { group: string; tokens: DesignToken[] }[] {
  const first = (token: DesignToken) => tokenLabel(token.name).split(/[-_]/)[0] ?? ''
  const counts = new Map<string, number>()
  for (const token of tokens) counts.set(first(token), (counts.get(first(token)) ?? 0) + 1)
  const groups = new Map<string, DesignToken[]>()
  for (const token of tokens) {
    const name = tokenLabel(token.name)
    const group = name.includes('-') && (counts.get(first(token)) ?? 0) > 1 ? first(token) : ''
    groups.set(group, [...(groups.get(group) ?? []), token])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : 0))
    .map(([group, list]) => ({ group, tokens: list }))
}

function LibraryTab({ library }: { library: ColorLibrary }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'grid'>(() => stored(VIEW_KEY, ['list', 'grid'] as const, 'list'))
  const colors = useMemo(() => sortTokens(library.tokens.filter((token) => token.type === 'color')), [library.tokens])
  const q = query.trim().toLowerCase()
  const matching = q ? colors.filter((token) => tokenLabel(token.name).toLowerCase().includes(q)) : colors
  const groups = groupTokens(matching)
  const swatch = (token: DesignToken) => resolveToken(library.tokens, token.name, library.theme) ?? 'transparent'
  const pickView = (next: 'list' | 'grid') => {
    setView(next)
    remember(VIEW_KEY, next)
  }
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-1 px-2 pt-2">
        <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-[7px] bg-sub px-2 focus-within:bg-surface focus-within:shadow-elevation-1-focus">
          <SearchIcon size={12} className="flex-none text-ink-faint" />
          <input
            aria-label={t('colorPicker.search')}
            placeholder={t('colorPicker.search')}
            className="w-full min-w-0 bg-transparent text-label text-ink outline-none placeholder:text-ink-faint"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <IconBtn label={t('colorPicker.listView')} pressed={view === 'list'} onClick={() => pickView('list')}>
          <ListIcon size="rail" />
        </IconBtn>
        <IconBtn label={t('colorPicker.gridView')} pressed={view === 'grid'} onClick={() => pickView('grid')}>
          <GridIcon size="rail" />
        </IconBtn>
      </div>
      <div className="h-[398px] overflow-y-auto px-2 pt-1 pb-2">
        {colors.length === 0 ? (
          <p className="px-1 pt-3 text-caption text-ink-faint">{t('colorPicker.noTokens')}</p>
        ) : matching.length === 0 ? (
          <p className="px-1 pt-3 text-caption text-ink-faint">{t('colorPicker.noMatch', { query })}</p>
        ) : (
          groups.map(({ group, tokens }) => (
            <section key={group || '-'} className="pt-2">
              <h4 className="px-1 pb-1 text-caption text-ink-faint">{group || t('colorPicker.ungrouped')}</h4>
              {view === 'grid' ? (
                <div className="grid grid-cols-8 gap-1.5 px-1">
                  {tokens.map((token) => (
                    <SwatchButton
                      key={token.name}
                      label={tokenLabel(token.name)}
                      css={swatch(token)}
                      selected={library.bound === token.name}
                      onClick={() => library.onPick(token.name)}
                    />
                  ))}
                </div>
              ) : (
                <div role="listbox" aria-label={group || t('colorPicker.ungrouped')} className="flex flex-col">
                  {tokens.map((token) => {
                    const bound = library.bound === token.name
                    return (
                      <button
                        key={token.name}
                        type="button"
                        role="option"
                        aria-selected={bound}
                        onClick={() => library.onPick(token.name)}
                        className={cn(
                          'flex h-7 items-center gap-2 rounded-[7px] px-1.5 text-left hover:bg-sub',
                          bound && 'bg-sub',
                        )}
                      >
                        <span
                          className="relative size-4 flex-none overflow-hidden rounded-[4px] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)]"
                          style={CHECKER}
                        >
                          <span className="absolute inset-0" style={{ background: swatch(token) }} />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-label text-ink">{tokenLabel(token.name)}</span>
                        {bound && <CheckIcon size={12} className="flex-none text-ink" />}
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  )
}

function CreateToken({ library, color, onDone }: { library: ColorLibrary; color: string; onDone: () => void }) {
  const t = useT()
  const [name, setName] = useState(() => tokenLabel(nextTokenName(library.tokens, 'color')))
  const [value, setValue] = useState(color)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const typed = normalizeTokenName(name)
  const ready = isTokenName(typed) && parseColor(value) !== null && !busy
  return (
    <form
      className="flex flex-col gap-2 p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready || !library.onCreate) return
        setBusy(true)
        setError(null)
        library
          .onCreate(typed, value.trim())
          .then(onDone)
          .catch((err: unknown) =>
            setError(err instanceof Error ? err.message.replace(/^\d+\s*/, '') : t('colorPicker.createFailed')),
          )
          .finally(() => setBusy(false))
      }}
    >
      <label className="flex h-7 items-center gap-1.5 rounded-[7px] bg-sub px-2 focus-within:bg-surface focus-within:shadow-elevation-1-focus">
        <span className="w-11 flex-none text-caption text-ink-faint">{t('colorPicker.tokenName')}</span>
        <input
          aria-label={t('colorPicker.tokenName')}
          autoFocus
          className="w-full min-w-0 bg-transparent font-mono text-[11px] text-ink outline-none"
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="flex h-7 items-center gap-1.5 rounded-[7px] bg-sub px-2 focus-within:bg-surface focus-within:shadow-elevation-1-focus">
        <span className="w-11 flex-none text-caption text-ink-faint">{t('colorPicker.tokenValue')}</span>
        <span className="relative size-3.5 flex-none overflow-hidden rounded-[3px]" style={CHECKER}>
          <span className="absolute inset-0" style={{ background: parseColor(value) ? value : 'transparent' }} />
        </span>
        <input
          aria-label={t('colorPicker.tokenValue')}
          className="w-full min-w-0 bg-transparent font-mono text-[11px] text-ink outline-none"
          value={value}
          disabled={busy}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      {error && <p className="text-caption text-accent-ink">{error}</p>}
      <button
        type="submit"
        disabled={!ready}
        className="h-7 rounded-[7px] bg-ink text-label font-medium text-paper disabled:opacity-30"
      >
        {busy ? t('colorPicker.creating') : t('colorPicker.create')}
      </button>
    </form>
  )
}
