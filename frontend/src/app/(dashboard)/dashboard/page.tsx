'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import { ArrowUp, Bot, MessageSquare, FileText, Loader2, Compass, FolderUp, NotebookPen, Clock3, ChevronRight, Bookmark, BookmarkCheck, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { QUEUED_PROMPT_KEY } from '@/lib/chat-activity'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { parseServerDate } from '@/lib/dates'
import Link from 'next/link'
import { toast } from 'sonner'

const statConfig = [
  { label: 'Conversations', key: 'conversations' as const, href: '/chat' },
  { label: 'Files', key: 'documents' as const, href: '/documents' },
  { label: 'Notes', key: 'notes' as const, href: '/notes' },
  { label: 'Agents', key: 'agents' as const, href: '/agents' },
]

const quickActions = [
  { label: 'Upload a file', href: '/documents', icon: FolderUp },
  { label: 'Research a topic', href: '/research', icon: Compass },
  { label: 'Browse agents', href: '/agents', icon: Bot },
]

type ActivityType = 'chat' | 'note' | 'document'
type ActivityFilter = 'all' | ActivityType

interface ActivityItem {
  id: string
  type: ActivityType
  title: string
  detail: string
  href: string
  updatedAt: string
}

const activityFilters: Array<{ label: string; value: ActivityFilter }> = [
  { label: 'All', value: 'all' },
  { label: 'Chats', value: 'chat' },
  { label: 'Notes', value: 'note' },
  { label: 'Files', value: 'document' },
]

const activityMeta = {
  chat: { label: 'Chat', icon: MessageSquare },
  note: { label: 'Note', icon: NotebookPen },
  document: { label: 'File', icon: FileText },
}

const FOCUS_STORAGE_KEY = 'agentic:dashboard-focus:v1'
const BUILT_IN_AGENT_COUNT = 11

/** One readable line from a Markdown reply. */
function plainPreview(markdown?: string) {
  return (markdown || '')
    .replace(/!\[[^\]]*\]\([^)]*\)?/g, 'Created an image')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*#>|]+/g, '')
    .trim()
}

function relativeTime(value: string) {
  const parsed = parseServerDate(value)
  if (!parsed) return ''
  const timestamp = parsed.getTime()
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000))
  if (seconds < 60) return 'Just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(parsed)
}

export default function DashboardPage() {
  const router = useRouter()
  const { data: session } = useSession()
  const [prompt, setPrompt] = useState('')
  const [stats, setStats] = useState({ agents: BUILT_IN_AGENT_COUNT, documents: 0, notes: 0, conversations: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activity, setActivity] = useState<ActivityItem[]>([])
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all')
  const [focusedIds, setFocusedIds] = useState<string[]>([])
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureTitle, setCaptureTitle] = useState('')
  const [captureContent, setCaptureContent] = useState('')
  const [captureTags, setCaptureTags] = useState('')
  const [capturing, setCapturing] = useState(false)

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(FOCUS_STORAGE_KEY)
      if (stored) setFocusedIds(JSON.parse(stored))
    } catch {
      window.localStorage.removeItem(FOCUS_STORAGE_KEY)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    const fetchStats = async () => {
      setLoading(true)
      try {
        const [agentsRes, docsRes, notesRes, convsRes] = await Promise.all([
          api.agents.list(),
          api.documents.list(),
          api.notes.list(),
          api.chat.listConversations()
        ])
        if (mounted) {
          setStats({
            agents: (agentsRes.success && agentsRes.data?.length ? agentsRes.data.length : BUILT_IN_AGENT_COUNT),
            documents: (docsRes.success && docsRes.data ? docsRes.data.length : 0),
            notes: (notesRes.success && notesRes.data ? notesRes.data.length : 0),
            conversations: (convsRes.success && convsRes.data ? convsRes.data.length : 0),
          })

          const recentItems: ActivityItem[] = []
          if (convsRes.success && convsRes.data) {
            recentItems.push(...convsRes.data.map((conversation) => ({
              id: `chat-${conversation.id}`,
              type: 'chat' as const,
              title: conversation.title || 'Untitled conversation',
              detail: plainPreview(conversation.lastMessage) || `${conversation.messageCount} messages`,
              href: `/chat?id=${encodeURIComponent(conversation.id)}`,
              updatedAt: conversation.updatedAt,
            })))
          }
          if (notesRes.success && notesRes.data) {
            recentItems.push(...notesRes.data.map((note) => ({
              id: `note-${note.id}`,
              type: 'note' as const,
              title: note.title || 'Untitled note',
              detail: note.preview || note.tags.join(', ') || 'Note',
              href: `/notes?note=${encodeURIComponent(note.id)}`,
              updatedAt: note.updatedAt,
            })))
          }
          if (docsRes.success && docsRes.data) {
            recentItems.push(...docsRes.data.map((document) => ({
              id: `document-${document.id}`,
              type: 'document' as const,
              title: document.fileName,
              detail: `${document.fileType.toUpperCase()} · ${document.status}`,
              href: `/documents?document=${encodeURIComponent(document.id)}`,
              updatedAt: document.updatedAt || document.createdAt,
            })))
          }
          recentItems.sort((a, b) => {
            return (parseServerDate(b.updatedAt)?.getTime() ?? 0) - (parseServerDate(a.updatedAt)?.getTime() ?? 0)
          })
          setActivity(recentItems)
          setError(null)
        }
      } catch (e) {
        if (mounted) setError('Failed to load dashboard data')
      } finally {
        if (mounted) setLoading(false)
      }
    }
    fetchStats()
    // The first load after sign-in can run before the backend session exists.
    window.addEventListener('refresh-conversations-list', fetchStats)
    return () => {
      mounted = false
      window.removeEventListener('refresh-conversations-list', fetchStats)
    }
  }, [])

  const visibleActivity = useMemo(() => {
    const filtered = activityFilter === 'all'
      ? activity
      : activity.filter((item) => item.type === activityFilter)
    return filtered.slice(0, 6)
  }, [activity, activityFilter])

  const focusedActivity = useMemo(() => {
    const focusOrder = new Map(focusedIds.map((id, index) => [id, index]))
    return activity
      .filter((item) => focusOrder.has(item.id))
      .sort((a, b) => (focusOrder.get(a.id) ?? 0) - (focusOrder.get(b.id) ?? 0))
  }, [activity, focusedIds])

  const toggleFocus = useCallback((id: string) => {
    setFocusedIds((current) => {
      const next = current.includes(id)
        ? current.filter((focusedId) => focusedId !== id)
        : [id, ...current].slice(0, 8)
      window.localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(next))
      return next
    })
  }, [])

  const resetCapture = useCallback(() => {
    setCaptureOpen(false)
    setCaptureTitle('')
    setCaptureContent('')
    setCaptureTags('')
  }, [])

  const captureNote = useCallback(async () => {
    const title = captureTitle.trim()
    const content = captureContent.trim()
    if (!title || !content || capturing) return

    setCapturing(true)
    const result = await api.notes.create({
      title,
      content,
      tags: captureTags.split(',').map((tag) => tag.trim()).filter(Boolean),
    })
    setCapturing(false)

    if (!result.success || !result.data) {
      toast.error(result.error || 'Could not save note')
      return
    }

    const now = new Date().toISOString()
    setActivity((current) => [{
      id: `note-${result.data!.id}`,
      type: 'note',
      title: result.data!.title,
      detail: content.slice(0, 120),
      href: `/notes?note=${encodeURIComponent(result.data!.id)}`,
      updatedAt: now,
    }, ...current])
    setStats((current) => ({ ...current, notes: current.notes + 1 }))
    resetCapture()
    toast.success('Note captured')
  }, [captureContent, captureTags, captureTitle, capturing, resetCapture])

  const startChat = (event: React.FormEvent) => {
    event.preventDefault()
    const question = prompt.trim()
    if (question) window.sessionStorage.setItem(QUEUED_PROMPT_KEY, question)
    router.push('/chat')
  }

  const firstName = session?.user?.name?.split(' ')[0]

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-9 py-2 sm:py-6">
      <section>
        <h1 className="text-2xl font-semibold text-foreground sm:text-[28px]">
          {firstName ? `Welcome back, ${firstName}` : 'Welcome back'}
        </h1>
        <form onSubmit={startChat} className="mt-5 flex items-center gap-2 rounded-2xl border border-border bg-card p-2 pl-4 shadow-sm focus-within:border-primary/50">
          <input
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            aria-label="Ask the assistant"
            placeholder="Ask a question, plan a task, or describe an image"
            className="h-10 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none"
          />
          <Button type="submit" size="icon" className="h-10 w-10 shrink-0 rounded-xl" aria-label="Start chat">
            <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.2} />
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {quickActions.map(({ label, href, icon: Icon }) => (
            <Button key={href} asChild variant="outline" size="sm" className="gap-2 bg-card text-[13px]">
              <Link href={href}><Icon className="h-4 w-4 text-primary" strokeWidth={1.6} />{label}</Link>
            </Button>
          ))}
          <Button variant="outline" size="sm" onClick={() => setCaptureOpen(true)} className="gap-2 bg-card text-[13px]">
            <NotebookPen className="h-4 w-4 text-primary" strokeWidth={1.6} />
            Capture a note
          </Button>
        </div>
      </section>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Some of your work could not be loaded</AlertTitle>
          <AlertDescription>The server may still be starting. Reload the page in a minute.</AlertDescription>
        </Alert>
      )}

      {focusedActivity.length > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold text-foreground">Focus list</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {focusedActivity.map((item) => {
              const meta = activityMeta[item.type]
              const Icon = meta.icon
              return (
                <div key={item.id} className="flex min-w-0 items-center gap-3 rounded-[7px] border border-border bg-card px-3 py-2.5">
                  <Icon className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.5} />
                  <Link href={item.href} className="min-w-0 flex-1 focus-visible:outline-none focus-visible:underline">
                    <span className="block truncate text-sm font-medium text-foreground">{item.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{meta.label}</span>
                  </Link>
                  <button type="button" onClick={() => toggleFocus(item.id)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label={`Remove ${item.title} from focus`} title="Remove from focus">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-4 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              Continue working
            </h2>
          </div>
          <div className="flex w-fit items-center rounded-[7px] border border-border bg-secondary p-0.5" aria-label="Filter recent activity">
            {activityFilters.map((filter) => (
              <button
                key={filter.value}
                type="button"
                onClick={() => setActivityFilter(filter.value)}
                className={`h-7 rounded-[5px] px-3 text-xs font-semibold transition-colors ${
                  activityFilter === filter.value
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                aria-pressed={activityFilter === filter.value}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-1 p-3" aria-label="Loading recent work">
            {[0, 1, 2].map((item) => (
              <div key={item} className="grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-2 py-3">
                <Skeleton className="h-8 w-8 rounded-md" />
                <div className="space-y-2">
                  <Skeleton className="h-3 w-2/5" />
                  <Skeleton className="h-2.5 w-3/4" />
                </div>
                <Skeleton className="h-7 w-7 rounded-md" />
              </div>
            ))}
          </div>
        ) : visibleActivity.length > 0 ? (
          <div className="divide-y divide-border">
            {visibleActivity.map((item) => {
              const meta = activityMeta[item.type]
              const Icon = meta.icon
              return (
                <div
                  key={item.id}
                  className="group grid min-h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                >
                  <Link href={item.href} className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-border bg-secondary text-muted-foreground group-hover:border-primary/30 group-hover:text-primary" aria-label={`Open ${item.title}`}>
                    <Icon className="h-4 w-4" strokeWidth={1.5} />
                  </Link>
                  <Link href={item.href} className="min-w-0 focus-visible:outline-none focus-visible:underline">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">{item.title}</span>
                      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{meta.label}</span>
                    </span>
                    <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">{item.detail}</span>
                  </Link>
                  <span className="flex items-center gap-3">
                    <span className="hidden whitespace-nowrap text-xs text-muted-foreground sm:block">{relativeTime(item.updatedAt)}</span>
                    <button
                      type="button"
                      onClick={() => toggleFocus(item.id)}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-card hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label={focusedIds.includes(item.id) ? `Remove ${item.title} from focus` : `Add ${item.title} to focus`}
                      title={focusedIds.includes(item.id) ? 'Remove from focus' : 'Add to focus'}
                    >
                      {focusedIds.includes(item.id) ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
                    </button>
                    <Link href={item.href} aria-label={`Open ${item.title}`}>
                      <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                    </Link>
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="flex h-40 flex-col items-center justify-center text-center">
            <Clock3 className="mb-3 h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
            <p className="text-xs font-semibold text-foreground">No recent {activityFilter === 'all' ? 'work' : `${activityMeta[activityFilter].label.toLowerCase()}s`}</p>
            <p className="mt-1 text-xs text-muted-foreground">New items will appear here as you use the workspace.</p>
          </div>
        )}
      </section>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
        {statConfig.map((stat) => (
          <Link key={stat.key} href={stat.href} className="bg-card px-5 py-4 hover:bg-secondary">
            <dt className="text-[13px] text-muted-foreground">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
              {loading ? <Skeleton className="h-8 w-12" /> : stats[stat.key]}
            </dd>
          </Link>
        ))}
      </dl>

      {captureOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" role="presentation">
          <button type="button" className="absolute inset-0 bg-[#26251e]/35 backdrop-blur-[2px]" onClick={resetCapture} aria-label="Close note capture" />
          <section role="dialog" aria-modal="true" aria-labelledby="capture-note-title" className="relative max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto rounded-[8px] border border-border bg-card shadow-2xl">
            <div className="flex items-start justify-between border-b border-border px-5 py-4">
              <div>
                <h2 id="capture-note-title" className="text-sm font-semibold text-foreground">Capture a note</h2>
                <p className="mt-1 text-xs text-muted-foreground">Save an idea without leaving your workspace.</p>
              </div>
              <button type="button" onClick={resetCapture} className="flex h-8 w-8 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-secondary hover:text-foreground" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 px-5 py-5" onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') captureNote()
            }}>
              <div className="space-y-1.5">
                <label htmlFor="capture-title" className="text-xs font-semibold text-foreground">Title</label>
                <Input id="capture-title" autoFocus value={captureTitle} onChange={(event) => setCaptureTitle(event.target.value)} placeholder="What should you remember?" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="capture-content" className="text-xs font-semibold text-foreground">Note</label>
                <Textarea id="capture-content" value={captureContent} onChange={(event) => setCaptureContent(event.target.value)} placeholder="Add the useful details..." className="min-h-32 resize-y" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="capture-tags" className="text-xs font-semibold text-foreground">Tags</label>
                <Input id="capture-tags" value={captureTags} onChange={(event) => setCaptureTags(event.target.value)} placeholder="research, follow-up" />
              </div>
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-border bg-secondary/50 px-5 py-3">
              <span className="hidden text-xs text-muted-foreground sm:block">Ctrl + Enter to save</span>
              <div className="ml-auto flex gap-2">
                <Button variant="outline" size="sm" onClick={resetCapture}>Cancel</Button>
                <Button size="sm" onClick={captureNote} disabled={capturing || !captureTitle.trim() || !captureContent.trim()} className="gap-2">
                  {capturing ? <Loader2 className="h-4 w-4 animate-spin" /> : <NotebookPen className="h-4 w-4" />}
                  Save note
                </Button>
              </div>
            </footer>
          </section>
        </div>
      ) : null}
    </div>
  )
}
