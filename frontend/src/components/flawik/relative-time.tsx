'use client'

import { useState } from 'react'
import { parseServerDate, relativeTime } from '@/lib/dates'
import { cn } from '@/lib/utils'

/** Click to switch between relative and exact time. Adapted from Flawik "Kibo Relative Time" (MIT). */
export function RelativeTime({ value, className }: { value?: string | null; className?: string }) {
  const [exact, setExact] = useState(false)
  const date = parseServerDate(value)
  if (!date) return null
  const full = date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        setExact((current) => !current)
      }}
      title={full}
      className={cn('whitespace-nowrap rounded text-[13px] tabular-nums text-muted-foreground hover:text-foreground', className)}
    >
      <time dateTime={date.toISOString()}>{exact ? full : relativeTime(value)}</time>
    </button>
  )
}
