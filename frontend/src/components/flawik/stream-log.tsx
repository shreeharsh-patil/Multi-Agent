import type { ReactNode } from 'react'
import { Check, LoaderCircle, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface StreamLogStep {
  id: string
  label: string
  detail?: string
  status: 'pending' | 'running' | 'done' | 'failed'
  content?: ReactNode
}

const STATUS_LABEL = { pending: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed' }

/** Steps on a vertical guide, driven by real events. Adapted from Flawik "Agent Stream Log" (MIT). */
export function StreamLog({ steps, className }: { steps: StreamLogStep[]; className?: string }) {
  return (
    <ol className={cn('relative space-y-3 pl-7', className)}>
      {steps.length > 1 && <span aria-hidden="true" className="absolute bottom-3 left-[9px] top-3 w-px bg-border" />}
      {steps.map((step) => (
        <li key={step.id} className="relative animate-row-slide-in">
          <span
            role="img"
            aria-label={STATUS_LABEL[step.status]}
            className={cn(
              'absolute -left-7 top-px grid h-[19px] w-[19px] place-items-center rounded-full border bg-card',
              step.status === 'running' && 'border-primary text-primary',
              step.status === 'done' && 'border-foreground/25 text-foreground',
              step.status === 'failed' && 'border-destructive/50 text-destructive',
              step.status === 'pending' && 'border-border',
            )}
          >
            {step.status === 'running' && <LoaderCircle className="h-3 w-3 animate-spin" />}
            {step.status === 'done' && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
            {step.status === 'failed' && <X className="h-2.5 w-2.5" strokeWidth={3} />}
          </span>
          <p className={cn('text-sm leading-5', step.status === 'running' ? 'font-medium text-foreground' : step.status === 'pending' ? 'text-muted-foreground' : 'text-foreground')}>
            {step.label}
          </p>
          {step.detail && <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">{step.detail}</p>}
          {step.content}
        </li>
      ))}
    </ol>
  )
}
