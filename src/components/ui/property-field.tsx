import type { FillPaint } from './fill-paint'
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'

import { cn } from '@/lib/utils'
import { useT } from '@/lib/i18n'
import { useValueScrub, stepLength } from '@/hooks/use-value-scrub'
import { slidePosition, useValueSlide } from '@/hooks/use-value-slide'
import { ColorSwatch } from './color-swatch'
import { UnlinkIcon } from './icons'
import { ColorPicker, type ColorLibrary, type ColorPhase, type ColorPickerTab } from './color-picker'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from './select'
import { usePickerSide } from './picker-controls'
import { Popover, PopoverAnchor, PopoverContent } from './popover'

/* The dense property controls of an inspector rail: a 26px row with a label
   column and one or more 26px fields, each carrying a faint unit at its
   right edge. Every field keeps a draft while it is being typed into and
   commits on blur or Enter; a new value from outside replaces the draft,
   unless keys have been typed into it since: the panel re-reads the layer
   once an edit is saved, a few hundred ms later, just when the next field
   is being typed into, and replacing the draft then lost the keys already
   typed. */

const fieldCls =
  'group relative flex h-[26px] min-h-[26px] min-w-0 flex-1 shrink-0 items-center gap-1 rounded-[7px] bg-sub px-2 font-mono text-[11px] text-ink focus-within:bg-surface focus-within:shadow-elevation-1-focus'
const unitCls = 'ml-auto flex-none font-sans text-[10.5px] text-ink-ghost'
const scrubUnitCls =
  'self-stretch content-center -mr-2 pr-2 pl-1 cursor-ew-resize touch-none select-none hover:text-ink'
/* a field's icon is its scrub handle, widened to the field's edge so it is easy to catch */
const scrubIconCls = 'self-stretch -ml-2 w-[22px] pl-2 cursor-ew-resize touch-none select-none hover:text-ink'

/** A field's whole text, selected (a triple-click, a tab into it) to be
 *  typed over, stays selected when a new value replaces it: setting an
 *  input's value drops the selection, and the keys typed next would land
 *  after the new value instead of replacing it. The returned `onSelect`
 *  tracks the selection; `onChange` forgets it, so a typed key is never
 *  selected and typed over by the next. */
function leaveOnEscape(e: KeyboardEvent<HTMLInputElement>, reset: () => void): boolean {
  if (e.key !== 'Escape') return false
  e.preventDefault()
  e.stopPropagation()
  flushSync(reset)
  e.currentTarget.blur()
  return true
}

function useWholeSelection(input: RefObject<HTMLInputElement | null>, text: string) {
  const whole = useRef(false)
  useLayoutEffect(() => {
    const el = input.current
    if (el && whole.current && el.ownerDocument.activeElement === el) el.select()
  }, [input, text])
  return {
    onSelect: (event: { currentTarget: HTMLInputElement }) => {
      const el = event.currentTarget
      whole.current = el.value !== '' && el.selectionStart === 0 && el.selectionEnd === el.value.length
    },
    onChange: () => {
      whole.current = false
    },
  }
}

/** The panel owns CSS snapshots and persistence; fields only own the gesture. */
export const PropertyScrubContext = createContext<{
  onStart: () => void
  onEnd: (cancel: boolean) => void
} | null>(null)

/** A read-only field in the same shell, for values the rail reports but does not edit. */
export function StaticField({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn(fieldCls, 'text-ink-soft', className)}>{children}</div>
}

export function FieldUnit({ children }: { children: ReactNode }) {
  return <span className={unitCls}>{children}</span>
}

export function PropertySection({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="border-b border-line-soft px-3 pt-[7px] pb-2.5 last:border-b-0">
      <div className="mb-[5px] flex min-h-5 items-center justify-between">
        <h3 className="text-label font-normal text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export function PropertyRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-1.5 grid min-h-[26px] grid-cols-[58px_1fr] items-center gap-1.5">
      <span className="truncate text-[11.5px] text-ink-faint" title={label}>
        {label}
      </span>
      <div className="flex min-w-0 gap-1.5">{children}</div>
    </div>
  )
}

/** A design token the field's property is bound to (`var(--name)` inline):
 *  the field shows the name in place of the value, and a click detaches it. */
export interface FieldToken {
  name: string
  /** the resolved colour, for a swatch */
  swatch?: string
  onDetach: () => void
}

/** The bound token's name, read-only, and the broken-chain control that
 *  detaches the field from it. */
function TokenChip({ token, onOpen }: { token: FieldToken; onOpen?: () => void }) {
  const t = useT()
  const name = 'min-w-0 flex-1 truncate rounded-[4px] bg-paper-deep px-1 text-left font-mono text-[10.5px] text-ink'
  return (
    <>
      {onOpen ? (
        <button
          type="button"
          className={cn(
            name,
            'cursor-pointer outline-none hover:bg-line-soft focus-visible:ring-2 focus-visible:ring-brand',
          )}
          title={t('inspector.tokenBound', { name: token.name })}
          onClick={onOpen}
        >
          {token.name}
        </button>
      ) : (
        <span className={name} title={t('inspector.tokenBound', { name: token.name })}>
          {token.name}
        </span>
      )}
      <button
        type="button"
        aria-label={t('inspector.tokenDetach', { name: token.name })}
        title={t('inspector.tokenDetach', { name: token.name })}
        className="ml-auto grid size-5 flex-none place-items-center rounded-[5px] text-ink-faint hover:bg-paper-deep hover:text-ink"
        onClick={token.onDetach}
      >
        <UnlinkIcon size={11} />
      </button>
    </>
  )
}

export function NumberField({
  label,
  value,
  unit: u,
  prefix,
  trailing,
  token,
  disabled,
  placeholder,
  className,
  onCommit,
  min = 0,
  max = Infinity,
  slider,
}: {
  label?: string
  value: number | null
  unit: string
  prefix?: ReactNode
  /** a control after the unit: the token menu */
  trailing?: ReactNode
  token?: FieldToken
  disabled?: boolean
  placeholder?: string
  className?: string
  onCommit: (v: number) => void
  min?: number
  max?: number
  /** the field doubles as a slider over this range: press and drag across it
   *  to set the value by the pointer's place; a click still edits the text */
  slider?: readonly [number, number]
}) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const shown = value === null ? '' : String(value)
  const [draft, setDraft] = useState(shown)
  /* keys typed since the field last committed or took up a value */
  const [typed, setTyped] = useState(false)
  const selection = useWholeSelection(input, draft)
  const [seen, setSeen] = useState({ value: shown, scrubbing: false })
  const scrubLifecycle = useContext(PropertyScrubContext)
  const scrub = useValueScrub({
    ...scrubLifecycle,
    value: draft,
    enabled: !disabled && draft.trim() !== '' && Number.isFinite(Number(draft)),
    min,
    max,
    onChange: (v) => {
      setTyped(false)
      setDraft(v)
      onCommit(Number(v))
    },
  })
  const slide = useValueSlide({
    ...scrubLifecycle,
    value: Number(draft),
    range: slider,
    enabled: !disabled && !token && draft.trim() !== '',
    onChange: (v) => {
      const next = Math.min(max, Math.max(min, v))
      setTyped(false)
      setDraft(String(next))
      onCommit(next)
    },
    onClick: () => {
      input.current?.focus()
      input.current?.select()
    },
  })
  const dragging = scrub.scrubbing || slide.sliding
  // A reply received during the drag still needs to replace the draft on
  // release, even when CSS constrained or rounded it back to the old value.
  if (seen.value !== shown || seen.scrubbing !== dragging) {
    setSeen({ value: shown, scrubbing: dragging })
    if (!dragging && !typed) setDraft(shown)
  }
  function commit() {
    setTyped(false)
    if (dragging) return
    const n = Number(draft)
    if (typed && draft.trim() !== '' && Number.isFinite(n) && n !== value) {
      const next = Math.min(max, Math.max(min, n))
      setDraft(String(next))
      onCommit(next)
    } else setDraft(shown)
  }
  const fill = slider ? slidePosition(Number(draft), slider) : 0
  /* the drag-to-adjust handle: the icon when the field has one, else the unit */
  const handle = scrub.canScrub
    ? {
        'data-scrub': true,
        title: t('inspector.scrubHint'),
        onPointerDown: scrub.onPointerDown,
        onClick: (e: MouseEvent) => e.preventDefault(),
      }
    : {}
  const iconHandle = !!prefix && !token
  return (
    <label
      className={cn(
        fieldCls,
        /* the whole field slides until it is being typed into */
        slide.canSlide &&
          'overflow-hidden cursor-ew-resize focus-within:cursor-auto [&:hover:not(:focus-within)>[data-slide]]:opacity-100',
        disabled && 'opacity-50',
        className,
      )}
      onPointerDown={slide.onPointerDown}
    >
      {/* the value's place on the track: shown on hover, held through a drag,
          gone while the text is being typed into */}
      {slide.canSlide && (
        <span
          aria-hidden
          data-slide
          className={cn(
            'pointer-events-none absolute inset-0 transition-opacity duration-100',
            slide.sliding ? 'opacity-100' : 'opacity-0',
          )}
        >
          <span className="absolute inset-y-0 left-0 bg-ink/10" style={{ width: `${fill * 100}%` }} />
          <span
            className="absolute top-1/2 h-3.5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_0.5px_rgba(0,0,0,.12),0_1px_2px_rgba(0,0,0,.25)]"
            style={{ left: `clamp(5px, ${fill * 100}%, calc(100% - 5px))` }}
          />
        </span>
      )}
      <span className="relative flex min-w-0 flex-1 items-baseline gap-1">
        {prefix && (
          <span
            className={cn(
              'grid w-3.5 flex-none place-items-center font-sans text-ink-faint',
              typeof prefix !== 'string' && 'self-center',
              iconHandle && scrub.canScrub && scrubIconCls,
            )}
            aria-hidden
            {...(iconHandle ? handle : {})}
          >
            {prefix}
          </span>
        )}
        {token ? (
          <TokenChip token={token} />
        ) : (
          <input
            ref={input}
            aria-label={label}
            disabled={disabled}
            placeholder={placeholder}
            className={cn(
              'w-full min-w-0 bg-transparent font-mono text-[11px] text-ink outline-none placeholder:text-ink-faint',
              trailing && 'group-hover:pr-5',
              slide.canSlide && 'cursor-[inherit]',
            )}
            value={draft}
            inputMode="decimal"
            onSelect={selection.onSelect}
            onChange={(e) => {
              selection.onChange()
              setTyped(true)
              setDraft(e.target.value)
            }}
            onBlur={commit}
            onKeyDown={(e) => {
              if (
                leaveOnEscape(e, () => {
                  setTyped(false)
                  setDraft(shown)
                })
              )
                return
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                const n = Number(draft) || 0
                const next = Math.min(max, Math.max(min, n + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)))
                setTyped(false)
                setDraft(String(next))
                onCommit(next)
              }
            }}
          />
        )}
      </span>
      {!token && (
        <span
          data-unit
          className={cn(unitCls, 'relative', !iconHandle && scrub.canScrub && scrubUnitCls)}
          {...(iconHandle ? {} : handle)}
        >
          {u}
        </span>
      )}
      {/* over the value's tail, left of the unit, so a scrub on the unit still finds it */}
      {trailing && <span className="absolute inset-y-0 right-7 flex items-center">{trailing}</span>}
    </label>
  )
}

export function TextField({
  label,
  value,
  mixed = false,
  unit: u,
  placeholder,
  className,
  onCommit,
  scrub: scrubbable = false,
  min,
  disabled,
}: {
  label?: string
  value: string
  mixed?: boolean
  unit?: string
  placeholder?: string
  /** `font-sans` on a field holding prose rather than a value */
  className?: string
  onCommit: (v: string) => void
  scrub?: boolean
  min?: number
  disabled?: boolean
}) {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(value)
  const [typed, setTyped] = useState(false)
  const selection = useWholeSelection(input, draft)
  const [seen, setSeen] = useState({ value, scrubbing: false })
  const scrubLifecycle = useContext(PropertyScrubContext)
  const scrub = useValueScrub({
    ...scrubLifecycle,
    value: draft,
    enabled: scrubbable && !disabled,
    min,
    onChange: (v) => {
      setTyped(false)
      setDraft(v)
      onCommit(v)
    },
  })
  if (seen.value !== value || seen.scrubbing !== scrub.scrubbing) {
    setSeen({ value, scrubbing: scrub.scrubbing })
    if (!scrub.scrubbing && !typed) setDraft(value)
  }
  function commit() {
    setTyped(false)
    if (scrub.scrubbing) return
    if (typed && (mixed || draft !== value)) onCommit(draft)
    else setDraft(value)
  }
  return (
    <label className={cn(fieldCls, className)}>
      <input
        ref={input}
        aria-label={label}
        className="w-full min-w-0 bg-transparent font-[inherit] text-[length:inherit] text-ink outline-none placeholder:text-ink-faint disabled:opacity-50"
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        onSelect={selection.onSelect}
        onChange={(e) => {
          selection.onChange()
          setTyped(true)
          setDraft(e.target.value)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (
            leaveOnEscape(e, () => {
              setTyped(false)
              setDraft(value)
            })
          )
            return
          if (scrubbable && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            const next = stepLength(draft, (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1), min)
            if (next !== undefined) {
              e.preventDefault()
              setTyped(false)
              setDraft(next)
              onCommit(next)
            }
          }
          if (mixed && !draft && (e.key === 'Backspace' || e.key === 'Delete')) setTyped(true)
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      {u && (
        <span
          data-unit
          data-scrub={scrub.canScrub || undefined}
          className={cn(unitCls, scrub.canScrub && scrubUnitCls)}
          title={scrub.canScrub ? t('inspector.scrubHint') : undefined}
          onPointerDown={scrub.onPointerDown}
          onClick={(e) => scrub.canScrub && e.preventDefault()}
        >
          {u}
        </span>
      )}
    </label>
  )
}

/** A CSS length keeps its unit while dragging; keywords remain editable text. */
export function LengthField({
  label,
  value,
  onCommit,
  placeholder,
}: {
  label?: string
  value: string | null
  onCommit: (v: string) => void
  placeholder?: string
}) {
  const length = /^(-?(?:\d+\.?\d*|\.\d+))([a-z%]+)?$/.exec(value ?? '')
  const unit = length?.[2] ?? 'px'
  return (
    <TextField
      label={label}
      value={length?.[1] ?? value ?? ''}
      mixed={value === null}
      unit={unit}
      placeholder={placeholder}
      scrub
      min={0}
      onCommit={(v) => onCommit(/^-?(?:\d+\.?\d*|\.\d+)$/.test(v.trim()) ? `${v.trim()}${unit}` : v)}
    />
  )
}

export function SelectField<T extends string>({
  value,
  options,
  label,
  placeholder,
  className,
  disabled,
  onChange,
}: {
  disabled?: boolean
  /** null shows `placeholder` (a mixed value) until an option is picked */
  value: T | null
  options: { value: T; label: string; group?: string }[]
  label?: string
  placeholder?: string
  className?: string
  onChange: (v: T) => void
}) {
  const [open, setOpen] = useState(false)
  const runs: { group?: string; options: typeof options }[] = []
  for (const o of options) {
    const last = runs.at(-1)
    if (last && last.group === o.group) last.options.push(o)
    else runs.push({ group: o.group, options: [o] })
  }
  const items = (list: typeof options) =>
    list
      .filter((option) => option.value !== '')
      .map((option) => (
        <SelectItem key={option.value} value={option.value}>
          {option.label}
        </SelectItem>
      ))
  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      value={value ?? ''}
      disabled={disabled}
      onValueChange={(next) => onChange(next as T)}
    >
      <SelectTrigger size="field" aria-label={label} value={value ?? ''} className={cn('flex-1', className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent
        onEscapeKeyDown={(event) => {
          event.stopPropagation()
          setOpen(false)
        }}
      >
        {runs.map((run, i) =>
          run.group ? (
            <SelectGroup key={i}>
              <SelectLabel className="px-2.5 py-1.5 text-caption text-ink-soft">{run.group}</SelectLabel>
              {items(run.options)}
            </SelectGroup>
          ) : (
            items(run.options)
          ),
        )}
      </SelectContent>
    </Select>
  )
}

export function ColorField({
  paint,
  paintName,
  previewImage,
  value,
  alpha,
  label,
  mixed = false,
  commitPickerOnChange = false,
  placeholder,
  className,
  trailing,
  token,
  library,
  dimmed,
  open: openProp,
  onOpenChange,
  tab: tabProp,
  onTabChange,
  onCommit,
}: {
  value: string | null
  paint?: FillPaint
  paintName?: string
  previewImage?: string
  alpha?: number
  label?: string
  mixed?: boolean
  commitPickerOnChange?: boolean
  /** shown for a null value in place of "none" (a mixed colour) */
  placeholder?: string
  className?: string
  trailing?: ReactNode
  token?: FieldToken
  library?: ColorLibrary
  dimmed?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  tab?: ColorPickerTab
  onTabChange?: (tab: ColorPickerTab) => void
  onCommit: (v: string | null, alpha?: number) => void
}) {
  const t = useT()
  const shown = value ?? ''
  const input = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(shown)
  const [typed, setTyped] = useState(false)
  const selection = useWholeSelection(input, draft)
  const [seen, setSeen] = useState(shown)
  const pickerContent = useRef<HTMLDivElement>(null)
  const [openState, setOpenState] = useState(false)
  const [tabState, setTabState] = useState<ColorPickerTab>('custom')
  const anchor = useRef<HTMLDivElement>(null)
  const open = openProp ?? openState
  const side = usePickerSide(open, anchor, 20)
  const tab = tabProp ?? tabState
  const gesture = useContext(PropertyScrubContext)
  const pending = useRef<{ hex: string; alpha: number } | null>(null)
  if (seen !== shown) {
    setSeen(shown)
    if (!typed) setDraft(shown)
  }
  function setOpen(next: boolean) {
    setOpenState(next)
    onOpenChange?.(next)
  }
  function setTab(next: ColorPickerTab) {
    setTabState(next)
    onTabChange?.(next)
  }
  function commit() {
    setTyped(false)
    if (!typed) {
      setDraft(shown)
      return
    }
    const v = draft.trim().toLowerCase()
    if (v === '') {
      if (value !== null || mixed) onCommit(null)
      return
    }
    const hex = v.startsWith('#') ? v : `#${v}`
    if (/^#[0-9a-f]{6}$/.test(hex)) {
      if (hex !== value) onCommit(hex)
    } else setDraft(shown)
  }
  function pick(next: { hex: string; alpha: number }, phase: ColorPhase) {
    const send = () => (alpha === undefined ? onCommit(next.hex) : onCommit(next.hex, next.alpha))
    if (phase === 'commit') return send()
    if (gesture && !commitPickerOnChange) {
      if (phase === 'start') gesture.onStart()
      if (phase === 'end') gesture.onEnd(false)
      else send()
      return
    }
    if (phase === 'end') {
      const last = pending.current
      pending.current = null
      if (last && alpha === undefined) onCommit(last.hex)
      else if (last) onCommit(last.hex, last.alpha)
    } else pending.current = next
  }
  const swatch = token ? token.swatch : value ? colorCss(value, alpha) : undefined
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={anchor} className={cn(fieldCls, 'gap-1.5', dimmed && 'text-ink-faint', className)}>
          <button
            type="button"
            aria-label={label ? t('inspector.pickLabel', { label: label.toLowerCase() }) : t('inspector.pickColour')}
            aria-expanded={open}
            onClick={() => {
              if (token && library) setTab('libraries')
              else if (!open) setTab('custom')
              setOpen(!open)
            }}
            className={cn(
              'size-3.5 flex-none cursor-pointer rounded-tag outline-none focus-visible:ring-2 focus-visible:ring-brand',
              dimmed && 'opacity-40',
            )}
          >
            <ColorSwatch color={swatch} image={previewImage} opacity={alpha} className="size-full" />
          </button>
          {token ? (
            <TokenChip
              token={token}
              onOpen={
                library
                  ? () => {
                      setTab('libraries')
                      setOpen(true)
                    }
                  : undefined
              }
            />
          ) : (
            <input
              ref={input}
              aria-label={label}
              className={cn(
                'w-full min-w-0 bg-transparent font-mono text-[11px] uppercase text-ink outline-none placeholder:normal-case placeholder:text-ink-faint',
                dimmed && 'text-ink-faint',
                trailing && 'group-hover:pr-5',
              )}
              value={draft}
              placeholder={paintName || placeholder || t('inspector.colorNone')}
              onSelect={selection.onSelect}
              onChange={(e) => {
                selection.onChange()
                setTyped(true)
                setDraft(e.target.value)
              }}
              onBlur={commit}
              onKeyDown={(e) => {
                if (
                  leaveOnEscape(e, () => {
                    setTyped(false)
                    setDraft(shown)
                  })
                )
                  return
                if (mixed && !draft && (e.key === 'Backspace' || e.key === 'Delete')) setTyped(true)
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
          )}
          {trailing && (
            <span className={cn('absolute inset-y-0 flex items-center', token ? 'right-7' : 'right-1')}>
              {trailing}
            </span>
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side={side}
        align="start"
        sideOffset={side === 'left' ? 20 : 8}
        className="w-[240px] overflow-x-hidden p-0"
        onKeyDown={(e) => e.stopPropagation()}
        onEscapeKeyDown={(e) => {
          if (pickerContent.current?.querySelector('[role="combobox"][aria-expanded="true"]')) e.preventDefault()
          e.stopPropagation()
        }}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div ref={pickerContent}>
          <ColorPicker
            paint={paint}
            value={value}
            alpha={alpha}
            library={library}
            tab={tab}
            onTabChange={setTab}
            onChange={pick}
            onClose={() => setOpen(false)}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function colorCss(hex: string, alpha: number | undefined): string {
  if (alpha === undefined || alpha >= 1) return hex
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
