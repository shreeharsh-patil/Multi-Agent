'use client'

import { useEffect, useState } from 'react'
import { ImageIcon } from 'lucide-react'
import { api } from '@/lib/api'
import { getAccessToken } from '@/lib/auth-store'

/** Private uploads need the auth header, which a plain <img src> cannot send. */
export function AttachmentThumbnail({ documentId, name, onOpen }: { documentId: string; name: string; onOpen: () => void }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | null = null
    const token = getAccessToken()
    fetch(api.documents.downloadUrl(documentId), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setSrc(objectUrl)
      })
      .catch(() => { /* the named placeholder stays visible */ })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [documentId])

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${name}`}
      className="flex h-32 min-w-32 max-w-[220px] items-center justify-center overflow-hidden rounded-xl border border-border bg-secondary"
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- object URL of a private file
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span className="flex max-w-full flex-col items-center gap-1 px-3 text-xs text-muted-foreground">
          <ImageIcon className="h-5 w-5" strokeWidth={1.5} />
          <span className="max-w-full truncate">{name}</span>
        </span>
      )}
    </button>
  )
}
