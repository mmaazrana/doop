import * as Tabs from '@radix-ui/react-tabs'
import { useLayoutEffect, useState, type ComponentProps, type ReactNode, type RefObject } from 'react'
import { tabChoiceClass, tabWellClass } from './tabs'
import { cn } from '@/lib/utils'
import { ChevronDownIcon } from './icons'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

export function usePickerSide(open: boolean, anchor: RefObject<HTMLElement | null>, gap: number) {
  const [beside, setBeside] = useState(true)
  useLayoutEffect(() => {
    if (!open) return
    function position() {
      const box = anchor.current?.getBoundingClientRect()
      if (!box) return
      const width = document.documentElement.clientWidth
      const clearance = 240 + gap + 12
      setBeside(width >= box.width + clearance && Math.max(box.left, width - box.right) >= clearance)
    }
    position()
    window.addEventListener('resize', position)
    return () => window.removeEventListener('resize', position)
  }, [open, anchor, gap])
  return beside ? 'left' : 'bottom'
}

export const PickerTabs = Tabs.Root
export const PickerPanel = Tabs.Content

export function PickerTabList(props: ComponentProps<typeof Tabs.List>) {
  return <Tabs.List className={tabWellClass} {...props} />
}

export function PickerTab({ className, ...props }: ComponentProps<typeof Tabs.Trigger>) {
  return <Tabs.Trigger className={cn(tabChoiceClass, 'h-6 px-2.5 text-label', className)} {...props} />
}

interface PickerSelectProps<T extends string> {
  label: string
  value: string
  options: readonly T[]
  labelFor: (value: T) => string
  onChange: (value: T) => void
  className?: string
}

export function NativePickerSelect<T extends string>({
  label,
  value,
  options,
  labelFor,
  onChange,
  className,
  icon,
}: PickerSelectProps<T> & { icon?: ReactNode }) {
  const selected = options.find((item) => item === value)
  return (
    <span
      className={cn(
        'relative inline-grid h-7 min-w-0 place-items-center rounded-[7px] has-focus-visible:outline-2 has-focus-visible:outline-brand',
        icon
          ? 'size-7 text-ink-soft hover:bg-paper-deep hover:text-ink'
          : 'border border-line-soft bg-sub/60 hover:bg-sub',
        className,
      )}
    >
      <select
        aria-label={label}
        title={icon && selected ? `${label} · ${labelFor(selected)}` : label}
        value={value}
        onChange={(event) => {
          const option = options[event.currentTarget.selectedIndex]
          if (option !== undefined) onChange(option)
        }}
        className={cn(
          'absolute inset-0 size-full cursor-pointer appearance-none rounded-[inherit] outline-none',
          icon ? 'opacity-0' : 'bg-transparent pr-5 pl-2 font-sans text-[11.5px] text-ink',
        )}
      >
        {options.map((item) => (
          <option key={item} value={item}>
            {labelFor(item)}
          </option>
        ))}
      </select>
      {icon ? (
        <span aria-hidden className="pointer-events-none grid place-items-center">
          {icon}
        </span>
      ) : (
        <ChevronDownIcon className="pointer-events-none absolute right-2 text-ink-faint" size={10} />
      )}
    </span>
  )
}

export function PickerSelect<T extends string>({
  label,
  value,
  options,
  labelFor,
  onChange,
  className,
}: PickerSelectProps<T>) {
  const [open, setOpen] = useState(false)
  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      value={value}
      onValueChange={(next) => {
        const option = options.find((item) => item === next)
        if (option !== undefined) onChange(option)
      }}
    >
      <SelectTrigger
        size="field"
        aria-label={label}
        title={label}
        className={cn('h-7 border border-line-soft bg-sub/60 hover:bg-sub', className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent onEscapeKeyDown={() => setOpen(false)} align="start" className="min-w-20">
        {options.map((item) => (
          <SelectItem key={item} value={item}>
            {labelFor(item)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
