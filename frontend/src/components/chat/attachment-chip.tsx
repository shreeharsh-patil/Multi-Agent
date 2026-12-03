'use client'

import { AlertCircle, FileText, Loader2, RotateCw, X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface AttachmentChipProps {
  name: string
  status: 'pending' | 'uploading' | 'done' | 'error'
  progress?: number
  previewUrl?: string
  onRemove: () => void
  onRetry: () => void
}

export function AttachmentChip({ name, status, progress, previewUrl, onRemove, onRetry }: AttachmentChipProps) {
  const failed = status === 'error'
  const note = failed
    ? 'Upload failed'
    : status === 'done'
      ? 'Ready'
      : progress && progress < 100 ? `Uploading ${Math.round(progress)}%` : 'Processing'

  return (
    <div
      className={cn(
        'flex h-14 max-w-full min-w-0 items-center gap-2.5 rounded-xl border bg-card pl-1.5 pr-1',
        failed ? 'border-destructive/40' : 'border-border',
      )}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary">
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL, nothing to optimise
          <img src={previewUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <FileText className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
        )}
      </span>
      <span className="min-w-0 max-w-[10rem]">
        <span className="block truncate text-[13px] font-medium text-foreground">{name}</span>
        <span className={cn('flex items-center gap-1 text-xs', failed ? 'text-destructive' : 'text-muted-foreground')}>
          {failed ? <AlertCircle className="h-3 w-3" /> : status !== 'done' && <Loader2 className="h-3 w-3 animate-spin" />}
          {note}
        </span>
      </span>
      {failed && (
        <button
          type="button"
          onClick={onRetry}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label={`Retry uploading ${name}`}
        >
          <RotateCw className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
        aria-label={`Remove ${name}`}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
