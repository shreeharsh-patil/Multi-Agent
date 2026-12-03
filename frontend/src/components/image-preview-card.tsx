'use client'

import React, { useState, useEffect, useRef, useMemo } from 'react'
import { Download, Maximize2, RefreshCw, AlertCircle, Wand2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { downloadSecureFile } from '@/lib/download'
import { getAccessToken } from '@/lib/auth-store'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'

interface ImagePreviewCardProps {
  src: string
  alt?: string
  /** Offers a follow-up change to this picture. */
  onEdit?: () => void
}

export const ImagePreviewCard = React.memo(function ImagePreviewCard({ src, alt = 'Generated Image', onEdit }: ImagePreviewCardProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  const imgRef = useRef<HTMLImageElement>(null)

  // Compute canonical image source with backend host resolution
  const resolvedSrc = useMemo(() => {
    let s = src?.trim() || ''
    if (!s) return ''

    // Convert relative API paths to absolute backend URLs
    if (s.startsWith('/api/')) {
      s = `${BACKEND_URL}${s}`
    }

    // Map legacy /download endpoint to inline /file endpoint
    if (s.includes('/api/documents/') && s.includes('/download')) {
      s = s.replace('/download', '/file')
    }

    // Strip attachment query parameters
    s = s.replace(/[?&]download=true/g, '')

    return s
  }, [src])

  // Final image URL prioritizing local Blob URL over raw resolved URL
  const activeImageSrc = useMemo(() => {
    if (blobUrl) return blobUrl
    if (retryCount > 0 && resolvedSrc) {
      return `${resolvedSrc}${resolvedSrc.includes('?') ? '&' : '?'}retry=${retryCount}`
    }
    return resolvedSrc
  }, [blobUrl, resolvedSrc, retryCount])

  // Clean up Blob URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      if (blobUrl && blobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(blobUrl)
      }
    }
  }, [blobUrl])

  // Reset states when source changes or user triggers a manual retry
  useEffect(() => {
    setIsLoading(true)
    setHasError(false)
    setErrorMessage('')
    setBlobUrl(null)

    // Check if the image element was already cached by the browser
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setIsLoading(false)
    }
  }, [resolvedSrc, retryCount])

  // Fallback handler to fetch the image via secure fetch and create a Blob URL
  const tryBlobFallback = async () => {
    if (!resolvedSrc) return false
    try {
      const headers: Record<string, string> = {}
      const token = getAccessToken()
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }

      const response = await fetch(resolvedSrc, { headers })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const blob = await response.blob()

      if (!blob || blob.size === 0) {
        throw new Error('Received 0-byte image file')
      }

      const newBlobUrl = URL.createObjectURL(blob)
      setBlobUrl(newBlobUrl)
      setHasError(false)
      setIsLoading(false)
      return true
    } catch (err: any) {
      console.warn('Blob fallback failed for image:', resolvedSrc, err)
      setErrorMessage(err.message || 'Unable to load image')
      return false
    }
  }

  const handleImageError = async () => {
    // If direct <img src> failed, attempt secure fetch Blob fallback
    if (!blobUrl) {
      const blobSuccess = await tryBlobFallback()
      if (blobSuccess) return
    }

    setIsLoading(false)
    setHasError(true)
  }

  const handleDownload = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    downloadSecureFile(activeImageSrc || resolvedSrc, 'generated-image.png')
  }

  const handleRetry = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setHasError(false)
    setIsLoading(true)
    setBlobUrl(null)
    setRetryCount((prev) => prev + 1)
  }

  return (
    <>
      <div className="my-3 w-full min-w-0 max-w-lg overflow-hidden rounded-xl border border-border bg-card">
        <div className={hasError ? '' : 'relative flex min-h-[220px] items-center justify-center bg-secondary'}>
        {isLoading && !hasError && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[13px] text-muted-foreground" role="status">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            Loading picture…
          </div>
        )}

        {/* Error Fallback Card */}
        {hasError ? (
          <div className="flex flex-col items-center justify-center p-6 text-center min-h-[220px] gap-2">
            <AlertCircle className="h-8 w-8 text-amber-500/80 mb-1" />
            <p className="text-sm font-medium text-foreground">The picture could not be loaded</p>
            {errorMessage && (
              <p className="max-w-xs text-[13px] text-muted-foreground">{errorMessage}</p>
            )}
            <div className="mt-2 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
              <Button type="button" variant="secondary" size="sm" onClick={handleRetry}>
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </Button>
              <Button type="button" size="sm" onClick={handleDownload}>
                <Download className="h-3.5 w-3.5" />
                Download file
              </Button>
            </div>
          </div>
        ) : (
          <img
            ref={imgRef}
            src={activeImageSrc}
            alt={alt}
            onLoad={() => {
              setIsLoading(false)
              setHasError(false)
            }}
            onError={handleImageError}
            onClick={() => setIsOpen(true)}
            className="block max-h-[520px] w-auto max-w-full cursor-zoom-in object-contain"
          />
        )}

        </div>
        {!hasError && !isLoading && (
          <div className="flex flex-wrap items-center gap-1 border-t border-border p-1.5">
            {onEdit && (
              <Button type="button" variant="ghost" size="sm" onClick={onEdit} className="gap-1.5 text-[13px]">
                <Wand2 className="h-4 w-4" /> Edit
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => setIsOpen(true)} className="gap-1.5 text-[13px]">
              <Maximize2 className="h-4 w-4" /> Expand
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={handleDownload} className="gap-1.5 text-[13px]">
              <Download className="h-4 w-4" /> Download
            </Button>
          </div>
        )}
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          className="flex h-[min(92dvh,900px)] max-w-5xl items-center justify-center border-white/10 bg-black/90 p-3 text-white sm:p-5"
          showCloseButton
        >
          <DialogTitle className="sr-only">{alt}</DialogTitle>
          <DialogDescription className="sr-only">Full-size generated image preview.</DialogDescription>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={handleDownload}
            className="absolute right-14 top-3 z-10 rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white"
            aria-label="Download image"
            title="Download image"
          >
            <Download className="h-5 w-5" />
          </Button>
          <img
            src={activeImageSrc}
            alt={alt}
            className="max-h-full w-auto max-w-full rounded-xl border border-white/10 object-contain shadow-2xl"
          />
        </DialogContent>
      </Dialog>
    </>
  )
})
