'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { Download, ExternalLink, FileText, FolderPlus, HardDrive, Loader2, Share2, Trash2 } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTable, type DataColumn } from '@/components/flawik/data-table'
import { Dropzone, UploadList, type UploadItem } from '@/components/flawik/dropzone'
import { EmptyState } from '@/components/flawik/empty-state'
import { RelativeTime } from '@/components/flawik/relative-time'
import { StatusBadge } from '@/components/flawik/status-badge'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { api, mkheaders } from '@/lib/api'
import { parseServerDate } from '@/lib/dates'
import { downloadSecureFile } from '@/lib/download'
import { formatBytes } from '@/lib/utils'

const ACCEPTED = ['.pdf', '.docx', '.pptx', '.txt', '.md', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'] as const

interface Document {
  id: string
  fileName: string
  fileType: string
  fileSize: number
  status: string
  chunks: number
  createdAt: string
  workspaceId?: string
  ocrPages?: number
  driveWebViewLink?: string
  driveFileId?: string
}

interface Workspace {
  id: string
  name: string
  color: string
  documentCount: number
}

export default function DocumentsPage() {
  const { data: session } = useSession()
  const accessToken = (session as any)?.accessToken
  const refreshToken = (session as any)?.refreshToken || ''
  const [documents, setDocuments] = useState<Document[]>([])
  const [loading, setLoading] = useState(false)
  const [uploads, setUploads] = useState<UploadItem[]>([])
  const uploadFiles = useRef(new Map<string, File>())
  const uploadQueue = useRef(Promise.resolve())
  const [pendingDelete, setPendingDelete] = useState<Document[]>([])
  const [deleting, setDeleting] = useState(false)
  const [importingFromDrive, setImportingFromDrive] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [selectedWorkspace, setSelectedWorkspace] = useState<string>('all')
  const [newWorkspaceName, setNewWorkspaceName] = useState('')
  const [creatingWorkspace, setCreatingWorkspace] = useState(false)
  const [inviteCopied, setInviteCopied] = useState(false)
  const [storageUsed, setStorageUsed] = useState<number | null>(null)
  const [highlightedDocumentId, setHighlightedDocumentId] = useState<string | null>(null)

  const fetchDocuments = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.documents.list(selectedWorkspace === 'all' ? undefined : selectedWorkspace)
      if (res.success && res.data) {
        setDocuments(res.data)
      } else {
        setError(res.error || 'Failed to load documents')
      }
    } catch (e) {
      setError('Failed to load documents')
    } finally {
      setLoading(false)
    }
  }, [selectedWorkspace])

  const fetchWorkspaces = useCallback(async () => {
    const res = await api.workspaces.list()
    if (res.success && res.data) {
      setWorkspaces(res.data)
    } else {
      console.warn('Failed to load workspaces:', res.error)
    }
  }, [])

  const fetchStorage = useCallback(async () => {
    try {
      const res = await api.documents.storage()
      if (res.success && res.data) {
        setStorageUsed(res.data.used)
      }
    } catch {
      // Storage info is non-critical; fall back to client-side total
    }
  }, [])

  useEffect(() => {
    fetchDocuments()
    fetchWorkspaces()
    fetchStorage()
  }, [fetchDocuments, fetchWorkspaces, fetchStorage])

  useEffect(() => {
    if (loading || documents.length === 0) return
    const documentId = new URLSearchParams(window.location.search).get('document')
    if (!documentId || !documents.some((document) => document.id === documentId)) return
    setHighlightedDocumentId(documentId)
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`row-${documentId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    const timer = window.setTimeout(() => setHighlightedDocumentId(null), 2600)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [documents, loading])

  const createWorkspace = async () => {
    if (!newWorkspaceName.trim()) return
    setCreatingWorkspace(true)
    const res = await api.workspaces.create({ name: newWorkspaceName.trim() })
    if (res.success && res.data) {
      setNewWorkspaceName('')
      await fetchWorkspaces()
      setSelectedWorkspace(res.data.id)
    } else setError(res.error || 'Could not create workspace')
    setCreatingWorkspace(false)
  }

  const copyWorkspaceInvite = async () => {
    if (selectedWorkspace === 'all' || selectedWorkspace === 'unfiled') return
    await navigator.clipboard?.writeText(`${window.location.origin}/shared/workspace/${selectedWorkspace}`)
    setInviteCopied(true)
    window.setTimeout(() => setInviteCopied(false), 2200)
  }

  const workspaceForUpload = selectedWorkspace === 'all' || selectedWorkspace === 'unfiled' ? undefined : selectedWorkspace

  const patchUpload = (id: string, patch: Partial<UploadItem>) =>
    setUploads((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)))

  const runUpload = async (id: string) => {
    const file = uploadFiles.current.get(id)
    if (!file) return
    patchUpload(id, { status: 'uploading', progress: 0, error: undefined })
    try {
      const res = await api.documents.upload(file, 'default', (progress) => patchUpload(id, { progress }), workspaceForUpload, accessToken, refreshToken)
      if (!res.success) throw new Error(res.error || 'Upload failed')
      patchUpload(id, { status: 'done', progress: 100 })
      uploadFiles.current.delete(id)
      await Promise.all([fetchDocuments(), fetchStorage()])
    } catch (e) {
      patchUpload(id, { status: 'failed', error: e instanceof Error ? e.message : 'Upload failed' })
    }
  }

  // One at a time: reading a file is the slow part and happens on the server.
  const enqueue = (id: string) => {
    uploadQueue.current = uploadQueue.current.then(() => runUpload(id))
  }

  const addFiles = (files: File[]) => {
    const items = files.map((file) => ({ id: crypto.randomUUID(), name: file.name, size: file.size, progress: 0, status: 'waiting' as const }))
    items.forEach((item, index) => uploadFiles.current.set(item.id, files[index]!))
    setUploads((previous) => [...items, ...previous.filter((item) => item.status !== 'done')])
    items.forEach((item) => enqueue(item.id))
  }

  const dismissUpload = (id: string) => {
    uploadFiles.current.delete(id)
    setUploads((previous) => previous.filter((item) => item.id !== id))
  }

  const confirmDelete = async () => {
    setDeleting(true)
    const removed = new Set<string>()
    for (const doc of pendingDelete) {
      const res = await api.documents.delete(doc.id).catch(() => null)
      if (res?.success) removed.add(doc.id)
    }
    const failed = pendingDelete.length - removed.size
    setDocuments((previous) => previous.filter((doc) => !removed.has(doc.id)))
    setDeleting(false)
    setPendingDelete([])
    void fetchStorage()
    if (removed.size) toast.success(removed.size === 1 ? 'File deleted' : `${removed.size} files deleted`)
    if (failed) toast.error(failed === 1 ? 'One file could not be deleted' : `${failed} files could not be deleted`)
  }

  const moveDocument = async (id: string, workspaceId: string) => {
    const res = await api.documents.moveToWorkspace(id, workspaceId === 'unfiled' ? undefined : workspaceId)
    if (res.success) {
      await fetchDocuments()
      await fetchWorkspaces()
    } else setError(res.error || 'Could not move document')
  }

  const handleImportFromDrive = async () => {
    if (!accessToken) {
      setError('Please connect Google Drive first from Settings')
      return
    }
    setImportingFromDrive(true)
    setError(null)
    try {
      const res = await api.drive.listFiles(accessToken, refreshToken)
      if (res.success && res.data) {
        const supportedMimes = [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'text/plain',
          'text/markdown',
          'image/png',
          'image/jpeg',
          'image/gif',
          'image/webp',
        ]
        const docs = res.data.files.filter(
          (f) => !f.isFolder && supportedMimes.includes(f.mimeType),
        )
        let imported = 0
        for (const doc of docs) {
          const downloadRes = await fetch(
            `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'}/api/drive/download/${doc.id}/content`,
            { headers: mkheaders(accessToken, refreshToken) },
          )
          if (downloadRes.ok) {
            const blob = await downloadRes.blob()
            const file = new File([blob], doc.name, { type: doc.mimeType })
            const uploadRes = await api.documents.upload(
              file,
              'default',
              undefined,
              workspaceForUpload,
              accessToken,
              refreshToken,
            )
            if (uploadRes.success) imported++
          }
        }
        await fetchDocuments()
        if (imported > 0) {
          toast.success(`Imported ${imported} ${imported === 1 ? 'file' : 'files'} from Google Drive`)
        } else {
          setError('No importable files found in Drive')
        }
      } else {
        setError(res.error || 'Could not read files from Google Drive')
      }
    } catch (e) {
      setError('Import from Drive failed')
    } finally {
      setImportingFromDrive(false)
    }
  }

  const totalSize = documents.reduce((sum, d) => sum + d.fileSize, 0)

  const columns = useMemo<DataColumn<Document>[]>(() => [
    {
      key: 'name',
      header: 'Name',
      sortValue: (doc) => doc.fileName,
      cell: (doc) => (
        <button
          type="button"
          onClick={() => downloadSecureFile(api.documents.downloadUrl(doc.id), doc.fileName)}
          className="block w-full min-w-0 rounded text-left"
        >
          <span className="block truncate font-medium text-foreground group-hover:underline">{doc.fileName}</span>
          <span className="block truncate text-[13px] text-muted-foreground">
            {doc.fileType.toUpperCase()}
            {doc.ocrPages ? `, ${doc.ocrPages} scanned ${doc.ocrPages === 1 ? 'page' : 'pages'} read` : ''}
          </span>
        </button>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      className: 'hidden w-36 sm:table-cell',
      sortValue: (doc) => doc.status,
      cell: (doc) => doc.status === 'ready'
        ? <StatusBadge tone="ok">Ready</StatusBadge>
        : doc.status === 'processing'
          ? <StatusBadge tone="busy">Reading</StatusBadge>
          : <StatusBadge tone="error">Failed</StatusBadge>,
    },
    {
      key: 'size',
      header: 'Size',
      className: 'hidden w-28 md:table-cell',
      sortValue: (doc) => doc.fileSize,
      cell: (doc) => <span className="text-[13px] tabular-nums text-muted-foreground">{formatBytes(doc.fileSize)}</span>,
    },
    {
      key: 'added',
      header: 'Added',
      className: 'hidden w-36 md:table-cell',
      sortValue: (doc) => parseServerDate(doc.createdAt)?.getTime() ?? 0,
      cell: (doc) => <RelativeTime value={doc.createdAt} />,
    },
    {
      key: 'workspace',
      header: 'Workspace',
      className: 'hidden w-44 lg:table-cell',
      cell: (doc) => (
        <select
          value={doc.workspaceId || 'unfiled'}
          onChange={(e) => moveDocument(doc.id, e.target.value)}
          aria-label={`Workspace for ${doc.fileName}`}
          className="h-8 w-full rounded-md border border-border bg-card px-2 text-[13px] text-foreground"
        >
          <option value="unfiled">None</option>
          {workspaces.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
        </select>
      ),
    },
    // moveDocument only reads the current workspace filter, which refetches the rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [workspaces, selectedWorkspace])

  const isWorkspace = selectedWorkspace !== 'all' && selectedWorkspace !== 'unfiled'

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5">
      <PageHeader
        title="Library"
        description="Files your agents can search, quote and look at."
        actions={
          <Button variant="outline" className="gap-2" onClick={handleImportFromDrive} disabled={importingFromDrive || !accessToken}>
            {importingFromDrive ? <Loader2 className="h-4 w-4 animate-spin" /> : <HardDrive className="h-4 w-4" />}
            Import from Drive
          </Button>
        }
      />

      <Dropzone
        accept={ACCEPTED}
        multiple
        title="Drop files here, or choose them"
        hint="PDF, Word, PowerPoint, text, Markdown and images, up to 50 MB each"
        onFiles={addFiles}
        onRejected={(names) => toast.error(`${names.join(', ')}: this file type is not supported`)}
      />
      <UploadList items={uploads} onRetry={enqueue} onDismiss={dismissUpload} />

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
          {error}
          <Button variant="ghost" size="sm" onClick={() => setError(null)}>Dismiss</Button>
        </div>
      )}

      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <select
            value={selectedWorkspace}
            onChange={(e) => setSelectedWorkspace(e.target.value)}
            aria-label="Workspace"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-base text-foreground sm:w-56 sm:flex-none sm:text-sm"
          >
            <option value="all">All files</option>
            <option value="unfiled">Not in a workspace</option>
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>{workspace.name} ({workspace.documentCount})</option>
            ))}
          </select>
          {isWorkspace && (
            <Button variant="outline" size="sm" onClick={copyWorkspaceInvite} className="h-9 gap-1.5">
              <Share2 className="h-4 w-4" /> {inviteCopied ? 'Link copied' : 'Share'}
            </Button>
          )}
        </div>
        <form
          className="flex min-w-0 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void createWorkspace()
          }}
        >
          <input
            value={newWorkspaceName}
            onChange={(e) => setNewWorkspaceName(e.target.value)}
            placeholder="New workspace name"
            aria-label="New workspace name"
            className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-base text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none sm:w-52 sm:flex-none sm:text-sm"
          />
          <Button type="submit" variant="outline" size="sm" disabled={creatingWorkspace || !newWorkspaceName.trim()} className="h-9 gap-1.5">
            <FolderPlus className="h-4 w-4" /> Create
          </Button>
        </form>
      </div>

      {!loading && documents.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={isWorkspace ? 'This workspace is empty' : 'No files yet'}
          description="Upload a file above, then ask about it in chat."
        />
      ) : (
        <>
          <DataTable
            rows={documents}
            columns={columns}
            rowId={(doc) => doc.id}
            rowLabel={(doc) => doc.fileName}
            searchLabel="Search files by name"
            initialSort={{ key: 'added', direction: 'desc' }}
            loading={loading}
            highlightedId={highlightedDocumentId}
            bulkActions={(rows) => (
              <Button size="sm" variant="destructive" className="h-9 gap-1.5" onClick={() => setPendingDelete(rows)}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            )}
            rowActions={(doc) => (
              <>
                {doc.driveWebViewLink && (
                  <a href={doc.driveWebViewLink} target="_blank" rel="noopener noreferrer" aria-label={`Open ${doc.fileName} in Google Drive`} title="Open in Google Drive" className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
                <button type="button" onClick={() => downloadSecureFile(api.documents.downloadUrl(doc.id), doc.fileName)} aria-label={`Download ${doc.fileName}`} title="Download" className="hidden h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground sm:grid">
                  <Download className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setPendingDelete([doc])} aria-label={`Delete ${doc.fileName}`} title="Delete" className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive">
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          />
          {!loading && (
            <p className="text-[13px] text-muted-foreground">
              {documents.length} {documents.length === 1 ? 'file' : 'files'} shown. {formatBytes(storageUsed ?? totalSize)} stored in total.
            </p>
          )}
        </>
      )}

      <ConfirmDialog
        open={pendingDelete.length > 0}
        onOpenChange={(open) => !open && !deleting && setPendingDelete([])}
        title={pendingDelete.length === 1 ? 'Delete this file?' : `Delete ${pendingDelete.length} files?`}
        description={`${pendingDelete.slice(0, 3).map((doc) => doc.fileName).join(', ')}${pendingDelete.length > 3 ? ` and ${pendingDelete.length - 3} more` : ''} will be removed, and agents will no longer be able to use ${pendingDelete.length === 1 ? 'it' : 'them'}.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  )
}
