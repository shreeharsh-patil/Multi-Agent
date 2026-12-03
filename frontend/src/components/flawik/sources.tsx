'use client'

import { useState } from 'react'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface Source {
  title: string
  href?: string
  /** Site name or page number. */
  origin?: string
  excerpt?: string
}

interface Citation {
  document_id?: string
  url?: string
  file_name?: string
  page_number?: number
  text?: string
}

export function citationToSource(citation: Citation): Source {
  let host: string | undefined
  try {
    host = citation.url ? new URL(citation.url).hostname.replace(/^www\./, '') : undefined
  } catch {
    host = undefined
  }
  return {
    title: citation.file_name || host || 'Document',
    href: citation.url || (citation.document_id ? `/documents?document=${encodeURIComponent(citation.document_id)}` : undefined),
    origin: host || (citation.page_number ? `Page ${citation.page_number}` : undefined),
    excerpt: citation.text,
  }
}

/** Collapsible source list. Adapted from Flawik "AI Sources" (MIT). */
export function Sources({ sources, className }: { sources: Source[]; className?: string }) {
  const [open, setOpen] = useState(false)
  if (!sources.length) return null
  const origins = [...new Set(sources.map((source) => source.origin || source.title))]

  return (
    <div className={cn('w-full max-w-xl rounded-xl border border-border bg-card', className)}>
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-[13px]">
        <span className="shrink-0 font-medium text-foreground">{sources.length} {sources.length === 1 ? 'source' : 'sources'}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{origins.join(', ')}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <ol className="divide-y divide-border border-t border-border">
          {sources.map((source, index) => (
            <li key={`${source.href || source.title}-${index}`}>
              <a href={source.href} target="_blank" rel="noopener noreferrer" className="group flex gap-3 px-3 py-2.5 hover:bg-secondary">
                <span className="w-4 shrink-0 text-right text-[13px] leading-5 tabular-nums text-muted-foreground">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm leading-5 text-foreground">{source.title}</span>
                  {source.origin && source.origin !== source.title && <span className="block truncate text-[13px] text-muted-foreground">{source.origin}</span>}
                  {source.excerpt && <span className="mt-1 line-clamp-2 block text-[13px] leading-5 text-muted-foreground">{source.excerpt}</span>}
                </span>
                {source.href && <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />}
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
