'use client'

import { useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import { StreamLog } from '@/components/flawik/stream-log'
import { Thinking, ThinkingDots } from '@/components/flawik/thinking'
import type { ActivityStep } from '@/lib/chat-activity'
import { cn } from '@/lib/utils'

interface ActivityTimelineProps {
  steps?: ActivityStep[]
  status?: string
  /** The response is still being produced. */
  active: boolean
  /** Some answer text is already visible. */
  hasContent: boolean
}

export function ActivityTimeline({ steps = [], status, active, hasContent }: ActivityTimelineProps) {
  const [expanded, setExpanded] = useState(false)

  if (!steps.length) {
    if (!active || hasContent) return null
    return <Thinking label={status || 'Thinking'} className="h-7" />
  }

  const running = steps.some((step) => step.status === 'running')
  const failed = steps.filter((step) => step.status === 'failed').length
  const open = expanded || (active && !hasContent)
  const summary = active && !hasContent
    ? running ? 'Working on it' : status || 'Writing the answer'
    : `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}${failed ? `, ${failed} failed` : ''}`

  return (
    <div className="mb-3 w-full max-w-xl rounded-xl border border-border bg-card" role="status" aria-live="polite">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-2 px-3 text-left text-[13px] font-medium text-foreground"
      >
        {active && !hasContent ? (
          <ThinkingDots />
        ) : failed === steps.length ? (
          <X className="h-4 w-4 shrink-0 text-destructive" />
        ) : (
          <Check className="h-4 w-4 shrink-0 text-[#1f8a65]" />
        )}
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="border-t border-border px-3 py-3">
          <StreamLog steps={steps} />
        </div>
      )}
    </div>
  )
}
