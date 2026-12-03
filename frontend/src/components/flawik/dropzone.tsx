'use client'

import { useRef, useState } from 'react'
import { Check, RotateCw, Upload, X } from 'lucide-react'
import { Meter } from '@/components/flawik/meter'
import { cn, formatBytes } from '@/lib/utils'

export interface UploadItem {
  id: string
  name: string
  size: number
  progress: number
  status: 'waiting' | 'uploading' | 'done' | 'failed'
  error?: string
}

interface DropzoneProps {
  /** File extensions, such as ".pdf". */
  accept: readonly string[]
  title: string
  hint: string
  onFiles: (files: File[]) => void
  onRejected?: (names: string[]) => void
  multiple?: boolean
  disabled?: boolean
  className?: string
}

export function splitByExtension(files: File[], accept: readonly string[]) {
  const allowed = (file: File) => accept.some((extension) => file.name.toLowerCase().endsWith(extension))
  return { accepted: files.filter(allowed), rejected: files.filter((file) => !allowed(file)) }
}

/** Adapted from Flawik "Halo Dropzone" (MIT). */
export function Dropzone({ accept, title, hint, onFiles, onRejected, multiple = false, disabled = false, className }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const take = (list: FileList | null) => {
    const { accepted, rejected } = splitByExtension(Array.from(list ?? []), accept)
    if (rejected.length) onRejected?.(rejected.map((file) => file.name))
    if (accepted.length) onFiles(multiple ? accepted : accepted.slice(0, 1))
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          if (!disabled) take(event.dataTransfer.files)
        }}
        className={cn(
          'flex w-full flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center disabled:opacity-60',
          over ? 'border-primary bg-primary/5' : 'border-foreground/20 bg-card hover:border-foreground/40',
          className,
        )}
      >
        <Upload className={cn('h-5 w-5', over ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.75} aria-hidden="true" />
        <span className="mt-2.5 text-[15px] font-medium text-foreground">{over ? 'Drop to upload' : title}</span>
        <span className="mt-1 text-[13px] text-muted-foreground">{hint}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept.join(',')}
        multiple={multiple}
        className="hidden"
        tabIndex={-1}
        aria-label={title}
        onChange={(event) => {
          take(event.target.files)
          event.target.value = ''
        }}
      />
    </>
  )
}

/** One row per file. Adapted from Flawik "File Upload" (MIT). */
export function UploadList({ items, onRetry, onDismiss }: { items: UploadItem[]; onRetry: (id: string) => void; onDismiss: (id: string) => void }) {
  if (!items.length) return null
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" aria-label="Uploads">
      {items.map((item) => (
        <li key={item.id} className="px-4 py-3">
          <div className="flex items-center gap-3 text-sm">
            <span className="min-w-0 flex-1 truncate text-foreground">{item.name}</span>
            <span className={cn('shrink-0 text-[13px] tabular-nums', item.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>
              {item.status === 'failed' ? item.error || 'Upload failed'
                : item.status === 'waiting' ? 'Waiting'
                : item.status === 'uploading' ? (item.progress >= 100 ? 'Reading file' : `${item.progress}%`)
                : formatBytes(item.size)}
            </span>
            {item.status === 'done' && <Check className="h-4 w-4 shrink-0 text-[#187352]" aria-label="Uploaded" />}
            {item.status === 'failed' && (
              <button type="button" onClick={() => onRetry(item.id)} aria-label={`Retry ${item.name}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground">
                <RotateCw className="h-4 w-4" />
              </button>
            )}
            {(item.status === 'failed' || item.status === 'done') && (
              <button type="button" onClick={() => onDismiss(item.id)} aria-label={`Dismiss ${item.name}`} className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {item.status === 'uploading' && <Meter value={item.progress} label={`Uploading ${item.name}`} className="mt-2" />}
        </li>
      ))}
    </ul>
  )
}
