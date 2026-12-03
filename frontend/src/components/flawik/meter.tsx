import { cn } from '@/lib/utils'

interface MeterProps {
  value: number
  label: string
  /** Show the label and percentage above the bar. */
  showLabel?: boolean
  className?: string
}

/** Adapted from Flawik "Coss Meter" (MIT). */
export function Meter({ value, label, showLabel = false, className }: MeterProps) {
  const percent = Math.min(100, Math.max(0, Math.round(value)))
  return (
    <div className={cn('w-full', className)}>
      {showLabel && (
        <div className="mb-1.5 flex items-center justify-between gap-3 text-[13px]">
          <span className="text-foreground">{label}</span>
          <span className="tabular-nums text-muted-foreground">{percent}%</span>
        </div>
      )}
      <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-300" style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
    </div>
  )
}
