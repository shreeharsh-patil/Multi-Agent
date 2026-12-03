'use client'

import { cn } from '@/lib/utils'

interface FilterPillsProps<T extends string> {
  options: readonly { value: T; label: string; count?: number }[]
  value: T
  onChange: (value: T) => void
  label: string
  className?: string
}

/** Adapted from Flawik "Smooth Tag Group" (MIT), as a single choice. */
export function FilterPills<T extends string>({ options, value, onChange, label, className }: FilterPillsProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn('scrollbar-none -mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 py-0.5 sm:flex-wrap', className)}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium',
              active ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:border-foreground/30',
            )}
          >
            {option.label}
            {option.count !== undefined && (
              <span className={cn('text-xs tabular-nums', active ? 'text-background/70' : 'text-muted-foreground')}>{option.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
