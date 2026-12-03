'use client'

import { useState } from 'react'
import { Check, ChevronDown, Loader2, X } from 'lucide-react'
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
    return (
      <p role="status" className="flex h-7 items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        {status || 'Thinking'}…
      </p>
    )
  }

  const running = steps.some((step) => step.status === 'running')
  const failed = steps.filter((step) => step.status === 'failed').length
  const open = expanded || (active && !hasContent)
  const summary = active && !hasContent
    ? running ? 'Working on it' : `${status || 'Writing the answer'}…`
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
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
        ) : failed === steps.length ? (
          <X className="h-4 w-4 shrink-0 text-destructive" />
        ) : (
          <Check className="h-4 w-4 shrink-0 text-[#1f8a65]" />
        )}
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ol className="space-y-2.5 border-t border-border px-3 py-3">
          {steps.map((step) => (
            <li key={step.id} className="flex items-start gap-2.5 text-[13px] leading-5">
              <span className="mt-0.5 shrink-0">
                {step.status === 'running' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="Running" />
                ) : step.status === 'failed' ? (
                  <X className="h-4 w-4 text-destructive" aria-label="Failed" />
                ) : (
                  <Check className="h-4 w-4 text-[#1f8a65]" aria-label="Done" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block text-foreground">{step.label}</span>
                {step.detail && <span className="line-clamp-2 block text-muted-foreground">{step.detail}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
