import { CheckCircle2, CircleDashed, LoaderCircle, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

export type StatusTone = 'ok' | 'busy' | 'off' | 'error'

const TONES = {
  ok: { Icon: CheckCircle2, className: 'text-[#187352]' },
  busy: { Icon: LoaderCircle, className: 'text-foreground' },
  off: { Icon: CircleDashed, className: 'text-muted-foreground' },
  error: { Icon: XCircle, className: 'text-destructive' },
}

/** Icon-first status text. Adapted from Flawik "Kibo Status" (MIT). */
export function StatusBadge({ tone, children, className }: { tone: StatusTone; children: React.ReactNode; className?: string }) {
  const { Icon, className: color } = TONES[tone]
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] font-medium', color, className)}>
      <Icon className={cn('h-3.5 w-3.5', tone === 'busy' && 'animate-spin')} aria-hidden="true" />
      {children}
    </span>
  )
}
