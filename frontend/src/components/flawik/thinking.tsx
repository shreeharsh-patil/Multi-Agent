'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

/** Nine dots lit in a diagonal wave. */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('grid shrink-0 grid-cols-3 gap-[2px] text-primary', className)}>
      {Array.from({ length: 9 }, (_, index) => (
        <span
          key={index}
          className="h-1 w-1 animate-dot-wave rounded-[1px] bg-current"
          style={{ animationDelay: `${((index % 3) + Math.floor(index / 3)) * 120}ms` }}
        />
      ))}
    </span>
  )
}

/** Adapted from Flawik "Agent Thinking" (MIT). */
export function Thinking({ label, className }: { label: string; className?: string }) {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const started = Date.now()
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className={cn('flex items-center gap-2.5 text-sm text-foreground', className)}>
      <ThinkingDots />
      <span role="status">{label}</span>
      {seconds >= 3 && <span aria-hidden="true" className="text-[13px] tabular-nums text-muted-foreground">{seconds}s</span>}
    </div>
  )
}
