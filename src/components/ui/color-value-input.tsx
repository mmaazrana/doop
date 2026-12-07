import { useState } from 'react'
import { cn } from '@/lib/utils'

const fieldCls =
  'h-7 min-w-0 rounded-[7px] bg-sub px-2 font-mono text-[11px] text-ink outline-none focus:bg-surface focus:shadow-elevation-1-focus'

export function DraftInput({
  value,
  label,
  className,
  onCommit,
  max,
}: {
  max?: number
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
      value={typed ? draft : value}
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setTyped(true)
        setDraft(e.target.value)
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (max !== undefined && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          const n = Number((typed ? draft : value).replace(/[°%]$/, ''))
          if (!Number.isFinite(n)) return
          e.preventDefault()
          const delta = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)
          const next = String(Math.max(0, Math.min(max, n + delta))) + (value.match(/[°%]$/)?.[0] ?? '')
          if (onCommit(next)) {
            setTyped(false)
            setDraft(next)
          }
          return
        }
        if (e.key === 'Enter') e.currentTarget.blur()
        else if (e.key === 'Escape') {
          setTyped(false)
          setDraft(value)
        }
      }}
    />
  )
}
