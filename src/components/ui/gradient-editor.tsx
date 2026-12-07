import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type RefObject } from 'react'
import { cssColor, parseHex, toHex } from '@/lib/colorModel'
import {
  degrees,
  gradientCss,
  insertStop,
  isGradientPaint,
  nextStopPosition,
  parseGradient,
  percent,
  stopList,
  type Gradient,
  type GradientStop,
} from '@/lib/gradient'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { ColorPhase } from './color-picker'
import type { FillPaint } from './fill-paint'
import { FlipHorizontal2Icon, HistoryIcon, MinusIcon, PlusIcon, XIcon } from './icons'
import { PickerSelect, usePickerSide } from './picker-controls'
import { Disclosure } from './collapsible'
import { Button } from './button'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from './popover'
import { IconButton } from './icon-button'
import { ColorSwatch } from './color-swatch'
import { DraftInput } from './color-value-input'

export type StopColorPickerComponent = ComponentType<{
  value: string
  alpha: number
  onChange: (color: { hex: string; alpha: number }, phase: ColorPhase) => void
}>

const checker = {
  backgroundImage: 'conic-gradient(#a5a5a5 25%, #dedede 0 50%, #a5a5a5 0 75%, #dedede 0)',
  backgroundSize: '8px 8px',
}
const initialCss = 'linear-gradient(90deg, #171717 0%, #ffffff 100%)'

function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <DraftInput
      label={label}
      value={value + '%'}
      max={100}
      className="w-full px-1 text-center"
      onCommit={(text) => {
        const raw = text.trim().replace(/%$/, '')
        if (!raw || !Number.isFinite(Number(raw))) return false
        onChange(percent(Number(raw)))
        return true
      }}
    />
  )
}

function GradientSource({ css, onApply, visual }: { css: string; onApply: (text: string) => void; visual: boolean }) {
  const t = useT()
  const [draft, setDraft] = useState(css)
  const [seen, setSeen] = useState(css)
  if (seen !== css) {
    setSeen(css)
    setDraft(css)
  }
  const valid =
    (isGradientPaint(draft.trim()) || /^var\(/i.test(draft.trim())) && CSS.supports('background-image', draft)
  return (
    <Disclosure
      key={String(visual)}
      label={t('colorPicker.gradientCss')}
      defaultOpen={!visual}
      className="border-t border-line-soft"
      triggerClassName="min-h-9 w-full justify-between px-3 text-label text-ink-soft hover:bg-paper-deep/50 focus-visible:-outline-offset-2 [&>svg]:mr-1 [&>svg]:rotate-90 data-[state=open]:[&>svg]:rotate-270"
      contentClassName="mt-0 px-3 pb-3"
    >
      <textarea
        aria-label={t('colorPicker.gradientCss')}
        aria-invalid={!valid}
        rows={3}
        spellCheck={false}
        value={draft}
        className="block max-h-40 min-h-16 w-full field-sizing-content resize-y rounded-row bg-sub p-2 font-mono text-caption leading-relaxed text-ink focus-visible:outline-1 focus-visible:outline-ink-soft"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            if (valid) onApply(draft.trim())
          }
        }}
      />
      {!valid && (
        <p role="status" className="mt-1 text-caption text-accent-ink">
          {t('colorPicker.invalidGradient')}
        </p>
      )}
      <div className="mt-2 flex justify-end">
        <Button
          type="button"
          variant="default"
          size="sm"
          disabled={!valid || draft === css}
          onClick={() => onApply(draft.trim())}
        >
          {t('colorPicker.applyGradient')}
        </Button>
      </div>
    </Disclosure>
  )
}

function StopColorSwatch({
  stop,
  number,
  panel,
  StopColorPicker,
  onChange,
}: {
  stop: GradientStop
  number: number
  panel: RefObject<HTMLDivElement | null>
  StopColorPicker: StopColorPickerComponent
  onChange: React.ComponentProps<StopColorPickerComponent>['onChange']
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const content = useRef<HTMLDivElement>(null)
  const side = usePickerSide(open, panel, 8)
  const label = t('colorPicker.editStop', { n: number })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {side === 'left' && <PopoverAnchor virtualRef={panel} />}
      <PopoverTrigger asChild>
        <button
          type="button"
          title={label}
          aria-label={label}
          className="size-4 shrink-0 rounded-tag focus-visible:outline-2 focus-visible:outline-ink-soft"
        >
          <ColorSwatch className="size-full" color={cssColor(stop.color)} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align="start"
        aria-label={label}
        className="w-[min(240px,calc(100vw-24px))] overflow-x-hidden p-0"
        onKeyDown={(e) => e.stopPropagation()}
        ref={content}
        onEscapeKeyDown={(e) => {
          if (
            (e.target instanceof Element && e.target.closest('[role="listbox"]')) ||
            content.current?.querySelector('[role="combobox"][aria-expanded="true"]')
          )
            e.preventDefault()
          e.stopPropagation()
        }}
      >
        <div className="flex h-10 items-center gap-2 border-b border-line-soft pr-2 pl-3">
          <h3 className="text-label font-medium text-ink">{t('colorPicker.stopNumber', { n: number })}</h3>
          <span className="mr-auto text-caption tabular-nums text-ink-faint">{stop.position}%</span>
          <IconButton
            className="size-7 hover:bg-sub"
            aria-label={t('colorPicker.closeStopColor')}
            onClick={() => setOpen(false)}
          >
            <XIcon size="rail" />
          </IconButton>
        </div>
        <StopColorPicker value={toHex(stop.color)} alpha={stop.color.a} onChange={onChange} />
      </PopoverContent>
    </Popover>
  )
}

function GradientPreview({
  model: g,
  onChange,
  onStart,
  onEnd,
}: {
  model: Gradient
  onChange: (g: Gradient) => void
  onStart: () => void
  onEnd: (cancel: boolean) => void
}) {
  const t = useT()
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 216, height: 100 })
  useLayoutEffect(() => {
    const preview = box.current
    if (!preview) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(preview)
    return () => observer.disconnect()
  }, [])
  const linear = g.kind === 'linear'
  const x = ((linear ? 50 : g.x) * size.width) / 100
  const y = ((linear ? 50 : g.y) * size.height) / 100
  const theta = (g.angle * Math.PI) / 180
  const dx = Math.sin(theta)
  const dy = -Math.cos(theta)
  const reach = (vx: number, vy: number) =>
    Math.min(
      vx > 0 ? (size.width - x) / vx : vx < 0 ? -x / vx : Infinity,
      vy > 0 ? (size.height - y) / vy : vy < 0 ? -y / vy : Infinity,
    )
  const forward = reach(dx, dy)
  const reverse = forward < 26 && reach(-dx, -dy) > forward
  const arm = g.kind === 'radial' && g.radius !== undefined ? (38 * g.radius) / 70.7 : 38
  const length = Math.max(14, Math.min(arm, (reverse ? reach(-dx, -dy) : forward) - 6))
  const sign = reverse ? -1 : 1
  const inset = (value: number, max: number) => Math.max(8, Math.min(max - 8, value))
  const centerX = inset(x, size.width)
  const centerY = inset(y, size.height)
  let gripX = inset(x + sign * length * dx, size.width)
  const gripY = inset(y + sign * length * dy, size.height)
  if (Math.hypot(gripX - centerX, gripY - centerY) < 20)
    gripX = inset(centerX + (x < size.width / 2 ? 22 : -22), size.width)
  const drag = useRef<{
    before: Gradient
    aim: boolean
    sign: number
    length: number
    offsetX: number
    offsetY: number
  } | null>(null)
  const angleLabel = t(g.kind === 'radial' ? 'colorPicker.radialHandle' : 'colorPicker.aimGradient')
  function point(e: React.PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (!active) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - rect.left) * size.width) / rect.width
    const py = ((e.clientY - rect.top) * size.height) / rect.height
    if (!active.aim) {
      onChange({
        ...g,
        x: percent((100 * (px + active.offsetX)) / size.width),
        y: percent((100 * (py + active.offsetY)) / size.height),
      })
      return
    }
    const ax = (px - x + active.offsetX) * active.sign
    const ay = (py - y + active.offsetY) * active.sign
    if (Math.hypot(ax, ay) < 1) return
    const raw = (Math.atan2(ax, -ay) * 180) / Math.PI
    const angle = degrees(e.shiftKey ? Math.round(raw / 15) * 15 : Math.round(raw))
    const radius =
      g.kind === 'radial'
        ? Math.max(1, Math.min(200, Math.round(((active.before.radius ?? 70.7) * Math.hypot(ax, ay)) / active.length)))
        : g.radius
    onChange({ ...g, angle, radius })
  }
  function finish(cancel: boolean) {
    const active = drag.current
    if (!active) return
    drag.current = null
    if (cancel) onChange(active.before)
    onEnd(cancel)
  }
  function key(e: React.KeyboardEvent, aim: boolean) {
    if (e.key === 'Escape') return finish(true)
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const delta = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1)
    if (aim)
      onChange({ ...g, angle: degrees(g.angle + delta), radius: g.kind === 'radial' ? (g.radius ?? 70.7) : g.radius })
    else {
      const axis = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? 'x' : 'y'
      onChange({ ...g, [axis]: percent(g[axis] + delta) })
    }
  }
  const handle =
    'absolute grid size-5 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full outline-offset-0 focus-visible:outline-2 focus-visible:outline-ink active:cursor-grabbing'
  return (
    <div
      ref={box}
      className="relative h-24 touch-none overflow-hidden rounded-control"
      style={checker}
      onPointerDown={(e) => {
        if (e.button !== 0 || drag.current) return
        const aim = (e.target as Element).closest('[data-gradient-angle]') !== null
        const handle = (e.target as Element).closest('button')
        const rect = e.currentTarget.getBoundingClientRect()
        const px = ((e.clientX - rect.left) * size.width) / rect.width
        const py = ((e.clientY - rect.top) * size.height) / rect.height
        drag.current = {
          before: g,
          aim: linear || aim,
          sign: aim ? sign : 1,
          length,
          offsetX: handle ? x - px + (aim ? sign * length * dx : 0) : 0,
          offsetY: handle ? y - py + (aim ? sign * length * dy : 0) : 0,
        }
        onStart()
        e.currentTarget.setPointerCapture(e.pointerId)
        if (!handle) point(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e)
      }}
      onPointerUp={() => finish(false)}
      onPointerCancel={() => finish(true)}
      onLostPointerCapture={() => finish(true)}
    >
      <div
        role="img"
        aria-label={t('colorPicker.gradientPreview')}
        className="size-full"
        style={{ backgroundImage: gradientCss(g) }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute h-px origin-left bg-white shadow-[0_1px_1px_#0009]"
        style={{
          left: centerX,
          top: centerY,
          width: Math.hypot(gripX - centerX, gripY - centerY),
          transform: `rotate(${Math.atan2(gripY - centerY, gripX - centerX)}rad)`,
        }}
      />
      {linear ? (
        <span
          aria-hidden
          className="pointer-events-none absolute size-1.5 -translate-1/2 rounded-full bg-white shadow-ring"
          style={{ left: centerX, top: centerY }}
        />
      ) : (
        <button
          type="button"
          className={handle}
          style={{ left: centerX, top: centerY }}
          aria-label={t('colorPicker.placeCenter')}
          title={t('colorPicker.placeCenter')}
          onKeyDown={(e) => key(e, false)}
        >
          <span className="size-2.5 rounded-full border-2 border-white bg-black/40 shadow-[0_0_0_1px_#0008]" />
        </button>
      )}
      <button
        type="button"
        data-gradient-angle
        className={handle}
        style={{ left: gripX, top: gripY }}
        aria-label={angleLabel}
        title={angleLabel}
        onKeyDown={(e) => key(e, true)}
      >
        <span className="size-2.5 rotate-45 rounded-[2px] border-2 border-white bg-black/50 shadow-[0_0_0_1px_#0008]" />
      </button>
    </div>
  )
}

export function GradientEditor({
  preview,
  css,
  onChange,
  gesture,
  StopColorPicker,
}: {
  preview: string
  css: string
  onChange: (css: string) => void
  gesture: FillPaint['gesture']
  StopColorPicker: StopColorPickerComponent
}) {
  const t = useT()
  const parsed = useMemo(() => parseGradient(css), [css])
  const [model, setModel] = useState(parsed)
  const [seen, setSeen] = useState(css)
  const [selected, setSelected] = useState(0)
  const [scrubbing, setScrubbing] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const ramp = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; pointer: number; before: Gradient; moved: boolean } | null>(null)
  const activeGesture = useRef<FillPaint['gesture']>(null)
  useEffect(
    () => () => {
      activeGesture.current?.onEnd(true)
    },
    [],
  )
  if (seen !== css) {
    setSeen(css)
    if (!scrubbing && (!parsed || !model || gradientCss(parsed) !== gradientCss(model))) {
      setModel(parsed)
    }
  }
  function write(next: Gradient) {
    setModel(next)
    onChange(gradientCss(next))
  }
  function begin() {
    setScrubbing(true)
    if (gesture && !activeGesture.current) {
      activeGesture.current = gesture
      gesture.onStart()
    }
  }
  function end(cancel = false) {
    setScrubbing(false)
    activeGesture.current?.onEnd(cancel)
    activeGesture.current = null
  }
  if (!model) {
    return (
      <>
        <div className="space-y-2 px-3 py-3">
          <div className="h-14 rounded-row" style={{ backgroundImage: preview }} />
          <p className="text-caption text-ink-soft">{t('colorPicker.customGeometry')}</p>
          <button
            type="button"
            className="rounded-row bg-sub px-2 py-1.5 text-label text-ink"
            onClick={() => onChange(initialCss)}
          >
            {t('colorPicker.newGradient')}
          </button>
        </div>
        <GradientSource css={css} visual={false} onApply={onChange} />
      </>
    )
  }
  const g = model
  const active = g.stops.find((s) => s.id === selected) ?? g.stops[0]!
  const changeStop = (id: number, patch: Partial<Pick<GradientStop, 'color' | 'position'>>) =>
    write({
      ...g,
      stops: g.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)).sort((a, b) => a.position - b.position),
    })
  function add(position: number) {
    const id = Math.max(...g.stops.map((s) => s.id)) + 1
    write({ ...g, stops: insertStop(g.stops, position, id) })
    setSelected(id)
  }
  function remove(id: number) {
    if (g.stops.length <= 2) return
    const index = g.stops.findIndex((s) => s.id === id)
    const stops = g.stops.filter((s) => s.id !== id)
    if (id === active.id) setSelected(stops[Math.min(index, stops.length - 1)]!.id)
    write({ ...g, stops })
  }
  function pointerPosition(clientX: number) {
    const box = ramp.current!.getBoundingClientRect()
    return percent(((clientX - box.left) * 100) / box.width)
  }
  function finishDrag(cancel: boolean) {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (cancel && d.moved) setModel(d.before)
    end(cancel)
  }
  return (
    <div ref={panel}>
      <div className="space-y-2.5 px-3 pt-2.5">
        <div className="flex items-center gap-1">
          <PickerSelect
            className="w-[88px]"
            label={t('colorPicker.gradientType')}
            value={g.kind}
            options={['linear', 'radial', 'conic'] as const}
            labelFor={(kind) => t(`colorPicker.${kind}`)}
            onChange={(kind) =>
              write({ ...g, kind, angle: kind === 'radial' && g.radius === undefined ? 90 : g.angle })
            }
          />
          {g.kind === 'radial' ? (
            <PickerSelect
              className="mr-auto min-w-0 flex-1"
              label={t('colorPicker.radialShape')}
              value={g.shape}
              options={['circle', 'ellipse'] as const}
              labelFor={(shape) => t(`colorPicker.${shape}`)}
              onChange={(shape) => write({ ...g, shape })}
            />
          ) : (
            <label className="mr-auto flex items-center gap-1.5" title={t('colorPicker.angle')}>
              <DraftInput
                label={t('colorPicker.angle')}
                className="w-12 px-1 text-center"
                value={g.angle + '°'}
                onCommit={(text) => {
                  const raw = text.trim().replace(/°$/, '')
                  if (!raw || !Number.isFinite(Number(raw))) return false
                  write({ ...g, angle: degrees(Number(raw)) })
                  return true
                }}
                max={360}
              />
            </label>
          )}
          <IconButton
            className="size-7 hover:bg-sub"
            aria-label={t('colorPicker.reverseGradient')}
            onClick={() =>
              write({ ...g, stops: [...g.stops].reverse().map((s) => ({ ...s, position: percent(100 - s.position) })) })
            }
          >
            <FlipHorizontal2Icon size="rail" />
          </IconButton>
          {g.kind !== 'radial' && (
            <IconButton
              className="size-7 hover:bg-sub"
              aria-label={t('colorPicker.rotateGradient')}
              onClick={() => write({ ...g, angle: degrees(g.angle - 90) })}
            >
              <HistoryIcon size="rail" />
            </IconButton>
          )}
        </div>
        <GradientPreview model={g} onChange={write} onStart={begin} onEnd={end} />
        {g.kind !== 'linear' && (
          <div className="grid grid-cols-2 gap-2 text-caption text-ink-soft">
            {(['x', 'y'] as const).map((axis) => (
              <label className="flex min-w-0 items-center gap-1 rounded-row bg-sub pl-2" key={axis}>
                {axis.toUpperCase()}
                <span className="min-w-0 flex-1">
                  <PercentField
                    label={t(axis === 'x' ? 'colorPicker.centerX' : 'colorPicker.centerY')}
                    value={g[axis]}
                    onChange={(v) => write({ ...g, [axis]: v })}
                  />
                </span>
              </label>
            ))}
          </div>
        )}
        <div className="flex items-center justify-between pt-1">
          <h3 className="text-label font-medium text-ink">{t('colorPicker.stops')}</h3>
          <IconButton
            className="size-7 hover:bg-sub"
            aria-label={t('colorPicker.addStop')}
            onClick={() => add(nextStopPosition(g.stops, active.id))}
          >
            <PlusIcon size="rail" />
          </IconButton>
        </div>
        <div className="px-2 pb-1">
          <div
            ref={ramp}
            className="relative h-5 cursor-crosshair touch-none rounded-[5px]"
            style={checker}
            title={t('colorPicker.rampHint')}
            onPointerDown={(e) => {
              if (e.button !== 0 || drag.current) return
              const handle = (e.target as Element).closest<HTMLButtonElement>('[role="slider"]')
              if (!handle) {
                add(pointerPosition(e.clientX))
                return
              }
              const id = Number(handle.dataset.stop)
              handle.focus()
              setSelected(id)
              drag.current = { id, pointer: e.pointerId, before: g, moved: false }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d || d.pointer !== e.pointerId) return
              const position = pointerPosition(e.clientX)
              if (g.stops.find((s) => s.id === d.id)?.position === position) return
              if (!d.moved) {
                begin()
                d.moved = true
              }
              changeStop(d.id, { position })
            }}
            onPointerUp={(e) => {
              if (drag.current?.pointer === e.pointerId) finishDrag(false)
            }}
            onPointerCancel={() => finishDrag(true)}
            onLostPointerCapture={() => finishDrag(true)}
          >
            <div
              className="pointer-events-none absolute inset-0 rounded-[5px]"
              style={{ backgroundImage: `linear-gradient(90deg, ${stopList(g.stops)})` }}
            />
            {g.stops.map((stop, i) => (
              <button
                key={stop.id}
                type="button"
                role="slider"
                data-stop={stop.id}
                aria-label={t('colorPicker.stopNumber', { n: i + 1 })}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={stop.position}
                aria-valuetext={stop.position + '%'}
                className={cn(
                  'absolute top-1/2 h-7 w-3.5 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize rounded-[4px] border-2 border-surface shadow-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
                  active.id === stop.id && 'z-[1] outline-1 outline-ink-soft',
                )}
                style={{ left: stop.position + '%', ...checker }}
                onFocus={() => setSelected(stop.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && drag.current) {
                    finishDrag(true)
                    return
                  }
                  if (e.key === 'Delete' || e.key === 'Backspace') {
                    e.preventDefault()
                    remove(stop.id)
                    return
                  }
                  const step = e.shiftKey ? 10 : 1
                  const moves: Record<string, number> = {
                    ArrowLeft: stop.position - step,
                    ArrowRight: stop.position + step,
                    ArrowDown: stop.position - step,
                    ArrowUp: stop.position + step,
                    Home: 0,
                    End: 100,
                  }
                  if (Object.hasOwn(moves, e.key)) {
                    e.preventDefault()
                    changeStop(stop.id, { position: percent(moves[e.key]!) })
                  }
                }}
              >
                <span className="block size-full rounded-[1px]" style={{ backgroundColor: cssColor(stop.color) }} />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="mx-3 mt-2 grid grid-cols-[42px_minmax(0,1fr)_38px_22px] gap-1 text-[10px] text-ink-soft"
      >
        <span>{t('colorPicker.positionLabel')}</span>
        <span>{t('colorPicker.colorLabel')}</span>
        <span>{t('colorPicker.opacity')}</span>
      </div>
      <div className="max-h-52 space-y-0.5 overflow-y-auto px-2 py-2">
        {g.stops.map((stop, i) => {
          const n = i + 1
          return (
            <div
              key={stop.id}
              onFocus={() => setSelected(stop.id)}
              className={cn(
                'grid grid-cols-[42px_minmax(0,1fr)_38px_22px] items-center gap-1 rounded-row px-1 py-1',
                stop.id === active.id && 'bg-paper-deep/70',
              )}
            >
              <PercentField
                label={t('colorPicker.stopPosition', { n })}
                value={stop.position}
                onChange={(position) => changeStop(stop.id, { position })}
              />
              <div className="flex min-w-0 items-center gap-1 rounded-row bg-sub pl-1.5">
                <StopColorSwatch
                  stop={stop}
                  number={n}
                  panel={panel}
                  StopColorPicker={StopColorPicker}
                  onChange={({ hex, alpha }, phase) => {
                    if (phase === 'start') begin()
                    const c = parseHex(hex)
                    if (c) changeStop(stop.id, { color: { ...c, a: alpha } })
                    if (phase === 'end') end()
                  }}
                />
                <DraftInput
                  label={t('colorPicker.stopHex', { n })}
                  value={toHex(stop.color).slice(1).toUpperCase()}
                  className="w-full px-0.5 uppercase"
                  onCommit={(text) => {
                    const c = parseHex(text)
                    if (!c) return false
                    changeStop(stop.id, {
                      color: { ...c, a: [4, 8].includes(text.trim().replace(/^#/, '').length) ? c.a : stop.color.a },
                    })
                    return true
                  }}
                />
              </div>
              <PercentField
                label={t('colorPicker.stopOpacity', { n })}
                value={percent(stop.color.a * 100)}
                onChange={(v) => changeStop(stop.id, { color: { ...stop.color, a: v / 100 } })}
              />
              <button
                type="button"
                disabled={g.stops.length <= 2}
                title={t('colorPicker.removeStop', { n })}
                aria-label={t('colorPicker.removeStop', { n })}
                className="grid size-[22px] place-items-center rounded-row text-ink-soft hover:bg-sub hover:text-ink disabled:opacity-25"
                onClick={() => remove(stop.id)}
              >
                <MinusIcon size={12} />
              </button>
            </div>
          )
        })}
      </div>
      <GradientSource css={css} visual onApply={onChange} />
    </div>
  )
}
