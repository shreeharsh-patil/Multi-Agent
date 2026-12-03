'use client'

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { cn } from '@/lib/utils'
import { useSidebar } from '@/context/sidebar-context'
import { api } from '@/lib/api'
import { parseServerDate } from '@/lib/dates'
import {
  LayoutDashboard,
  Bot,
  BookOpen,
  StickyNote,
  Search,
  Calendar,
  HardDrive,
  Settings,
  PanelLeftClose,
  PanelLeft,
  Plus,
  Trash2,
  FolderOpen,
  FileText,
  ImageIcon,
  Pencil,
  BrainCircuit,
  Workflow,
  ListChecks,
  FileCode,
  GalleryVerticalEnd,
  LibraryBig,
  BarChart2,
  CloudSun,
  Users,
  X,
  ChevronDown,
} from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { toast } from 'sonner'
import { openCommandPalette } from '@/components/command-palette'

type NavItem = { name: string; href: string; icon: typeof Bot }

const primaryNavigation: NavItem[] = [
  { name: 'Home', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Agents', href: '/agents', icon: Bot },
  { name: 'Research', href: '/research', icon: Search },
  { name: 'Library', href: '/documents', icon: BookOpen },
  { name: 'Workflows', href: '/workflows', icon: Workflow },
]

const moreNavigation: NavItem[] = [
  { name: 'Agent swarm', href: '/swarm', icon: Users },
  { name: 'Task runner', href: '/task-runner', icon: ListChecks },
  { name: 'Code agent', href: '/code-agent', icon: FileCode },
  { name: 'Data analysis', href: '/data-analysis', icon: BarChart2 },
  { name: 'Notes', href: '/notes', icon: StickyNote },
  { name: 'Flashcards', href: '/flashcards', icon: GalleryVerticalEnd },
  { name: 'Planner', href: '/planner', icon: Calendar },
  { name: 'Drive', href: '/drive', icon: HardDrive },
  { name: 'Memory', href: '/memory', icon: BrainCircuit },
  { name: 'Prompt library', href: '/templates', icon: LibraryBig },
  { name: 'Weather and news', href: '/weather-news', icon: CloudSun },
]

interface SidebarConversation {
  id: string
  title: string
  createdAt: string
}

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const activeConversationId = pathname === '/chat' ? searchParams?.get('id') : null
  const { data: session } = useSession()
  const { isCollapsed, toggle, mobileMenuOpen, setMobileMenuOpen } = useSidebar()
  const collapsed = isCollapsed && !mobileMenuOpen
  
  const [conversations, setConversations] = useState<SidebarConversation[]>([])
  const [conversationSearch, setConversationSearch] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')
  const [pendingDelete, setPendingDelete] = useState<SidebarConversation | null>(null)
  const [deletingConversation, setDeletingConversation] = useState(false)
  const [activeWorkspace, setActiveWorkspace] = useState('all')
  const inMoreTools = moreNavigation.some((item) => pathname === item.href || pathname.startsWith(item.href + '/'))
  const [moreOpen, setMoreOpen] = useState(inMoreTools)
  useEffect(() => {
    if (inMoreTools) setMoreOpen(true)
  }, [inMoreTools])

  const isChatRoute = pathname === '/chat' || pathname.startsWith('/chat/')
  const [documents, setDocuments] = useState<any[]>([])
  const [loadingDocuments, setLoadingDocuments] = useState(false)

  const fetchDocuments = useCallback(async () => {
    if (!isChatRoute) return
    setLoadingDocuments(true)
    try {
      const res = await api.documents.list(activeWorkspace === 'all' ? undefined : activeWorkspace === 'unfiled' ? '__unfiled__' : activeWorkspace)
      if (res.success && res.data) {
        setDocuments(res.data)
      } else {
        console.warn("Failed to load sidebar documents:", res.error)
      }
    } catch (err) {
      console.error("Error loading sidebar documents", err)
    } finally {
      setLoadingDocuments(false)
    }
  }, [isChatRoute, activeWorkspace])

  useEffect(() => {
    if (isChatRoute && session) {
      fetchDocuments()
    }
  }, [isChatRoute, session, fetchDocuments])

  useEffect(() => {
    const handleRefresh = () => {
      fetchDocuments()
    }
    window.addEventListener('refresh-documents-list', handleRefresh)
    return () => window.removeEventListener('refresh-documents-list', handleRefresh)
  }, [fetchDocuments])

  useEffect(() => {
    const handleWorkspaceChange = (e: Event) => {
      const workspaceId = (e as CustomEvent).detail
      setActiveWorkspace(workspaceId)
    }
    window.addEventListener('workspace-changed', handleWorkspaceChange)
    return () => window.removeEventListener('workspace-changed', handleWorkspaceChange)
  }, [])

  // Fetch recent conversations for history section
  const loadSidebarHistory = useCallback(() => {
    api.chat.listConversations()
      .then((res) => {
        if (res.success && res.data) {
          setConversations(res.data.map(c => ({
            id: c.id,
            title: c.title,
            createdAt: c.createdAt
          })))
        }
      })
      .catch(err => console.error("Error loading sidebar history", err))
  }, [])

  useEffect(() => {
    loadSidebarHistory()
    window.addEventListener('refresh-conversations-list', loadSidebarHistory)
    return () => window.removeEventListener('refresh-conversations-list', loadSidebarHistory)
  }, [pathname, loadSidebarHistory])


  // Ctrl+B shortcut to toggle sidebar collapse
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggle])


  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname, setMobileMenuOpen])

  // Group conversations by date
  const { today, yesterday, previous7Days, older } = useMemo(() => {
    const todayList: SidebarConversation[] = []
    const yesterdayList: SidebarConversation[] = []
    const previous7DaysList: SidebarConversation[] = []
    const olderList: SidebarConversation[] = []

    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const yesterdayStart = new Date(todayStart)
    yesterdayStart.setDate(yesterdayStart.getDate() - 1)
    const sevenDaysAgo = new Date(todayStart)
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7)

    const q = conversationSearch.trim().toLowerCase()
    const visible = q
      ? conversations.filter((c) => c.title.toLowerCase().includes(q))
      : conversations

    visible.forEach((conv) => {
      const date = parseServerDate(conv.createdAt) ?? now
      if (date >= todayStart) {
        todayList.push(conv)
      } else if (date >= yesterdayStart) {
        yesterdayList.push(conv)
      } else if (date >= sevenDaysAgo) {
        previous7DaysList.push(conv)
      } else {
        olderList.push(conv)
      }
    })

    return {
      today: todayList,
      yesterday: yesterdayList,
      previous7Days: previous7DaysList,
      older: olderList,
    }
  }, [conversations, conversationSearch])

  const handleNewChat = () => {
    if (isChatRoute) {
      window.dispatchEvent(new Event('start-new-chat'))
      router.replace('/chat')
      setMobileMenuOpen(false)
      return
    }
    router.push('/chat')
    setMobileMenuOpen(false)
  }

  const handleDeleteConversation = (conversation: SidebarConversation, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setPendingDelete(conversation)
  }

  const confirmDeleteConversation = async () => {
    if (!pendingDelete || deletingConversation) return
    setDeletingConversation(true)
    const id = pendingDelete.id
    try {
      const res = await api.chat.deleteConversation(id)
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete conversation')
      }
      setConversations(prev => prev.filter(c => c.id !== id))
      setPendingDelete(null)
      if (id === activeConversationId) router.push('/chat')
      toast.success('Conversation deleted')
    } catch (error) {
      console.error('Failed to delete conversation:', error)
      toast.error(error instanceof Error ? error.message : 'Failed to delete conversation')
    } finally {
      setDeletingConversation(false)
    }
  }

  const startRename = (id: string, currentTitle: string, e: React.MouseEvent) => {
    e.stopPropagation()
    e.preventDefault()
    setRenamingId(id)
    setRenameText(currentTitle)
  }

  const cancelRename = () => {
    setRenamingId(null)
    setRenameText('')
  }

  const saveRename = async (id: string) => {
    const title = renameText.trim()
    if (!title) {
      cancelRename()
      return
    }
    const res = await api.chat.renameConversation(id, title)
    if (res.success && res.data) {
      setConversations(prev => prev.map(c => (c.id === id ? { ...c, title: res.data!.title } : c)))
    } else {
      toast.error(res.error || 'The conversation could not be renamed')
    }
    cancelRename()
  }

  const renderHistorySection = (title: string, list: SidebarConversation[]) => {
    if (list.length === 0) return null
    return (
      <div className="space-y-1 mb-4">
        <h4 className="px-3 pb-1 text-xs font-medium text-muted-foreground">
          {title}
        </h4>
        <div className="space-y-0.5">
          {list.map((conv) => {
            const isActive = activeConversationId === conv.id
            const isRenaming = renamingId === conv.id
            return (
              <div
                key={conv.id}
                className={cn(
                  "group relative flex min-h-9 min-w-0 items-center rounded-lg",
                  isActive
                    ? "bg-accent/70 font-medium text-foreground"
                    : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                )}
              >
                {isRenaming ? (
                  <Input
                    value={renameText}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameText(e.target.value)}
                    onBlur={() => saveRename(conv.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); saveRename(conv.id) }
                      else if (e.key === 'Escape') { e.preventDefault(); cancelRename() }
                    }}
                    className="h-8 w-full text-xs"
                    aria-label={`Rename ${conv.title}`}
                  />
                ) : (
                  <>
                    <Link
                      href={`/chat?id=${conv.id}`}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={isActive ? 'page' : undefined}
                      className="block w-full truncate rounded-lg py-2 pl-3 pr-[4.5rem] text-[13px] lg:pr-3 lg:group-focus-within:pr-[4.5rem] lg:group-hover:pr-[4.5rem]"
                    >
                      {conv.title}
                    </Link>

                    {/* Hover actions */}
                    <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                      <button
                        onClick={(e) => startRename(conv.id, conv.title, e)}
                        className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                        title="Rename"
                        aria-label={`Rename ${conv.title}`}
                      >
                        <Pencil className="h-3.5 w-3.5 stroke-[1.5]" />
                      </button>
                      <button
                        onClick={(e) => handleDeleteConversation(conv, e)}
                        className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
                        title="Delete"
                        aria-label={`Delete ${conv.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5 stroke-[1.5]" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderNavItem = (item: NavItem, isMobile: boolean) => {
    const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
    const iconOnly = collapsed && !isMobile
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={() => setMobileMenuOpen(false)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={iconOnly ? item.name : undefined}
        title={iconOnly ? item.name : undefined}
        className={cn(
          'flex items-center rounded-lg text-sm font-medium',
          iconOnly ? 'mx-auto h-10 w-10 justify-center' : 'h-9 w-full gap-3 px-3 max-lg:h-11',
          isActive ? 'bg-accent/70 text-foreground' : 'text-muted-foreground hover:bg-accent/40 hover:text-foreground',
        )}
      >
        <item.icon className={cn('h-[18px] w-[18px] shrink-0 stroke-[1.5]', isActive && 'text-primary')} />
        {!iconOnly && <span className="truncate">{item.name}</span>}
      </Link>
    )
  }

  const renderSidebarContent = (isMobile: boolean) => (
    <>
      {/* Top Header Section */}
      <div className="flex shrink-0 flex-col gap-2.5 border-b border-border p-3.5">
        <div className="flex items-center justify-between h-9">
          {collapsed && !isMobile ? (
            <button
              onClick={toggle}
              className="h-9 w-9 rounded-[8px] border border-border bg-card flex items-center justify-center transition-all hover:bg-secondary/40 duration-200 shadow-xs shrink-0 mx-auto cursor-pointer"
              title="Expand sidebar (Ctrl+B)"
            >
              <PanelLeft className="h-4.5 w-4.5 text-muted-foreground" />
            </button>
          ) : (
            <>
              <Link href="/dashboard" className="flex items-center gap-2.5 group">
                <div className="h-9 w-9 rounded-[8px] border border-border bg-card flex items-center justify-center transition-all group-hover:scale-105 duration-200 shadow-xs shrink-0">
                  <Image src="/logo.png" alt="Agentic Logo" width={24} height={24} className="h-6 w-6 object-contain" />
                </div>
                <span className="font-sans font-normal text-lg tracking-[-0.03em] text-foreground">
                  Agentic
                </span>
              </Link>
              <button
                onClick={isMobile ? () => setMobileMenuOpen(false) : toggle}
                className="flex h-11 w-11 items-center justify-center rounded-[8px] text-muted-foreground transition-colors hover:bg-card hover:text-foreground cursor-pointer"
                title={isMobile ? "Close menu" : "Collapse sidebar (Ctrl+B)"}
                aria-label={isMobile ? "Close navigation menu" : "Collapse sidebar"}
              >
                {isMobile ? (
                  <X className="h-4.5 w-4.5 stroke-[1.5]" />
                ) : (
                  <PanelLeftClose className="h-4.5 w-4.5 stroke-[1.5]" />
                )}
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={openCommandPalette}
          className={cn(
            'flex h-9 items-center rounded-[8px] border border-border bg-card text-muted-foreground shadow-xs transition-colors hover:bg-secondary/40 hover:text-foreground',
            (collapsed && !isMobile) ? 'w-9 justify-center self-center' : 'w-full gap-2.5 px-3',
          )}
          title="Search workspace (Ctrl+K)"
          aria-label="Search workspace"
        >
          <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          {(!collapsed || isMobile) ? (
            <>
              <span className="flex-1 text-left text-[13px]">Search</span>
              <kbd className="rounded-[4px] border border-border bg-secondary px-1.5 py-0.5 text-xs text-muted-foreground">Ctrl K</kbd>
            </>
          ) : null}
        </button>

        {/* New Chat Button */}
        <button
          onClick={() => { handleNewChat(); if (isMobile) setMobileMenuOpen(false); }}
          className={cn(
            "flex items-center justify-center rounded-[8px] border border-border text-[13px] font-semibold text-foreground transition-all active:scale-[0.98] shadow-xs bg-card cursor-pointer",
            (collapsed && !isMobile)
              ? "h-9 w-9 hover:bg-secondary/40 mx-auto gap-0" 
              : "w-full py-2 hover:bg-secondary/40 gap-2"
          )}
          title="New Chat"
        >
          <Plus className="h-4 w-4 stroke-[1.5]" />
          <span className={cn(
            "transition-all duration-300 ease-in-out whitespace-nowrap overflow-hidden",
            (collapsed && !isMobile) ? "opacity-0 w-0" : "opacity-100 w-auto"
          )}>
            New chat
          </span>
        </button>
      </div>

      {/* Main Navigation Links */}
      <div className="flex-1 px-3 py-3 space-y-4 overflow-y-auto overflow-x-hidden scrollbar-thin">
        <nav aria-label="Workspace" className="space-y-0.5">
          {primaryNavigation.map((item) => renderNavItem(item, isMobile))}
          {collapsed && !isMobile ? (
            <div className="space-y-0.5 border-t border-border pt-2">
              {moreNavigation.map((item) => renderNavItem(item, isMobile))}
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setMoreOpen((open) => !open)}
                aria-expanded={moreOpen}
                className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-accent/40 hover:text-foreground"
              >
                <ChevronDown className={cn('h-[18px] w-[18px] shrink-0 stroke-[1.5] transition-transform', !moreOpen && '-rotate-90')} />
                More tools
              </button>
              {moreOpen && moreNavigation.map((item) => renderNavItem(item, isMobile))}
            </>
          )}
        </nav>

        {/* Documents Explorer Section */}
        {isChatRoute && (!collapsed || isMobile) && (
          <div className="space-y-2 pt-4 border-t border-border">
            <div className="px-3 flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Files
              </span>
              <FolderOpen className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            
            <div className="px-1 max-h-[220px] overflow-y-auto scrollbar-thin">
              {loadingDocuments ? (
                <div className="space-y-2 px-2 py-2" aria-label="Loading documents">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-4/5" />
                  <Skeleton className="h-8 w-11/12" />
                </div>
              ) : documents.length === 0 ? (
                <div className="px-2 py-3 text-xs text-muted-foreground px-2">
                  Files you add to a chat appear here.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {documents.map((doc) => {
                    const fileType = doc.fileType.toLowerCase()
                    const isImg = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(fileType)
                    const Icon = isImg ? ImageIcon : FileText
                    return (
                      <button
                        key={doc.id}
                        onClick={() => {
                          const event = new CustomEvent('open-document-tab', { detail: doc })
                          window.dispatchEvent(event)
                          if (isMobile) setMobileMenuOpen(false)
                        }}
                        className="w-full flex items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-xs transition-all hover:bg-background text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate flex-1 text-[13px]">{doc.fileName}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* History / Conversations Section */}
        <div className={cn(
          "transition-all duration-300 ease-in-out overflow-hidden",
          (collapsed && !isMobile) ? "opacity-0 h-0 pointer-events-none" : "opacity-100 h-auto pt-4 border-t border-border"
        )}>
          {conversations.length > 0 && (
            <>
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={conversationSearch}
                  onChange={(e) => setConversationSearch(e.target.value)}
                  placeholder="Search chats"
                  className="h-8 bg-card pl-8 text-xs"
                  aria-label="Search conversations"
                />
              </div>
              {renderHistorySection("Today", today)}
              {renderHistorySection("Yesterday", yesterday)}
              {renderHistorySection("Previous 7 Days", previous7Days)}
              {renderHistorySection("Older", older)}
            </>
          )}
        </div>
      </div>

      {/* Footer Profile Section */}
      <div className={cn("p-4 border-t border-border bg-secondary/85 shrink-0", (collapsed && !isMobile) ? "px-2" : "px-4")}>
        <div className={cn("flex items-center", (collapsed && !isMobile) ? "justify-center" : "gap-3")}>
          <div className="relative group/tooltip">
            <Avatar className="h-9 w-9 border border-border cursor-pointer shrink-0" onClick={() => { router.push('/settings'); if (isMobile) setMobileMenuOpen(false); }}>
              <AvatarImage src={session?.user?.image ?? ''} alt={session?.user?.name ?? ''} />
              <AvatarFallback className="bg-card text-xs text-muted-foreground font-semibold uppercase">
                {session?.user?.name?.charAt(0) ?? 'U'}
              </AvatarFallback>
            </Avatar>
          </div>

          {(!collapsed || isMobile) && (
            <div className="flex-1 flex items-center justify-between transition-all duration-300 ease-in-out min-w-0">
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[13px] font-semibold text-foreground truncate leading-tight">
                    {session?.user?.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-[4px] bg-primary text-primary-foreground text-xs font-semibold select-none shrink-0">
                    Pro
                  </span>
                </div>
                <span className="text-xs text-muted-foreground truncate">
                  {session?.user?.email}
                </span>
              </div>
              
              <Link 
                href="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 hover:bg-card rounded-[8px] text-muted-foreground hover:text-foreground transition-colors shrink-0 ml-2"
                title="Settings"
              >
                <Settings className="h-4 w-4 stroke-[1.5]" />
              </Link>
            </div>
          )}
        </div>
      </div>
    </>
  )

  return (
    <>
      {/* Accessible mobile navigation powered by the shadcn Sheet pattern. */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="flex h-[100dvh] w-[min(88vw,300px)] max-w-[300px] flex-col overflow-hidden border-r border-border bg-secondary p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] lg:hidden"
        >
          <SheetTitle className="sr-only">Navigation menu</SheetTitle>
          <SheetDescription className="sr-only">Navigate Agentic, search conversations, and open workspace tools.</SheetDescription>
          {renderSidebarContent(true)}
        </SheetContent>
      </Sheet>

      {/* Desktop Sidebar (In-flow flex layout item strictly for lg+ screens) */}
      <aside 
        className={cn(
          "relative z-40 hidden h-full shrink-0 flex-col overflow-hidden border-r border-border bg-secondary transition-all duration-350 ease-in-out lg:flex",
          collapsed ? "w-[68px]" : "w-[280px]"
        )}
      >
        {renderSidebarContent(false)}
      </aside>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => { if (!open && !deletingConversation) setPendingDelete(null) }}
        title="Delete conversation?"
        description={pendingDelete ? `This will permanently delete “${pendingDelete.title}”. This action cannot be undone.` : 'This action cannot be undone.'}
        confirmLabel="Delete"
        destructive
        loading={deletingConversation}
        onConfirm={confirmDeleteConversation}
      />
    </>
  )
}
