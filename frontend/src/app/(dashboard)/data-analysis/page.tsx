'use client'

import React, { useState, useCallback, useRef, useEffect } from 'react'
import { Send, Trash2, ChevronDown, ChevronUp, Table2, TrendingUp } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Dropzone } from '@/components/flawik/dropzone'
import { Thinking } from '@/components/flawik/thinking'
import { PageHeader } from '@/components/page-header'
import { readReply } from '@/lib/api'
import { getAccessToken } from '@/lib/auth-store'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'

async function apiFetch(endpoint: string, opts: RequestInit = {}) {
  const token = getAccessToken()
  const headers: Record<string, string> = {}
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (!(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${BACKEND_URL}${endpoint}`, {
    ...opts,
    headers: { ...headers, ...(opts.headers as Record<string, string> | undefined) },
  })
  return readReply<any>(res)
}

interface ColumnStat {
  count: number
  nulls: number
  numeric: boolean
  min?: number
  max?: number
  mean?: number
  sum?: number
}

interface SessionInfo {
  session_id: string
  filename: string
  row_count: number
  column_count: number
  headers: string[]
  preview: string[][]
  stats: Record<string, ColumnStat>
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: Date
}

interface ChartData {
  type: 'bar' | 'line' | 'pie' | 'scatter'
  title: string
  labels: string[]
  datasets: Array<{ label: string; data: number[] }>
}

function parseChartBlocks(content: string): { text: string; charts: ChartData[] } {
  const charts: ChartData[] = []
  const text = (content || '').replace(/```chart\n([\s\S]*?)```/g, (_, json) => {
    try { charts.push(JSON.parse(json.trim())) } catch { /* ignore */ }
    return `[[chart-${charts.length}]]`
  })
  return { text, charts }
}

const CHART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#f97316', '#ef4444']

function MiniChart({ chart }: { chart: ChartData }) {
  const W = 460, H = 200, PAD = 36

  if (chart.type === 'pie') {
    const data = chart.datasets[0]?.data ?? []
    const total = data.reduce((a, b) => a + b, 0)
    if (!total) return null
    let angle = -Math.PI / 2
    const cx = W / 2, cy = H / 2, r = Math.min(W, H) / 2 - 20
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        {data.map((val, i) => {
          const sweep = (val / total) * 2 * Math.PI
          const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle)
          angle += sweep
          const x2 = cx + r * Math.cos(angle), y2 = cy + r * Math.sin(angle)
          const large = sweep > Math.PI ? 1 : 0
          const midA = angle - sweep / 2
          const lx = cx + r * 0.65 * Math.cos(midA), ly = cy + r * 0.65 * Math.sin(midA)
          return (
            <g key={i}>
              <path d={`M${cx},${cy} L${x1},${y1} A${r},${r} 0 ${large},1 ${x2},${y2} Z`}
                fill={CHART_COLORS[i % CHART_COLORS.length]} stroke="currentColor" strokeWidth="1" className="text-card" />
              {val / total > 0.05 && <text x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize="9" fill="#ffffff" fontWeight="600">{chart.labels?.[i]?.slice(0, 8)}</text>}
            </g>
          )
        })}
      </svg>
    )
  }

  const dataset = chart.datasets[0]
  if (!dataset) return null
  const vals = dataset.data ?? []
  const maxV = Math.max(...vals, 0.001), minV = Math.min(...vals, 0)
  const range = maxV - minV || 1
  const colW = (W - PAD * 2) / (vals.length || 1)
  const toY = (v: number) => PAD + ((maxV - v) / range) * (H - PAD * 2)

  if (chart.type === 'line' || chart.type === 'scatter') {
    const pts = vals.map((v, i) => `${PAD + i * colW + colW / 2},${toY(v)}`).join(' ')
    return (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
        <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="currentColor" strokeWidth="1" className="text-border" />
        <polyline points={pts} fill="none" stroke={CHART_COLORS[0]} strokeWidth="2.5" strokeLinejoin="round" />
        {vals.map((v, i) => (
          <circle key={i} cx={PAD + i * colW + colW / 2} cy={toY(v)} r="4" fill={CHART_COLORS[0]} />
        ))}
        {chart.labels?.map((l, i) => (
          <text key={i} x={PAD + i * colW + colW / 2} y={H - PAD + 14} textAnchor="middle" fontSize="9" fill="currentColor" className="text-muted-foreground">{l.slice(0, 8)}</text>
        ))}
      </svg>
    )
  }

  // Bar chart (default)
  const bw = colW * 0.72
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
      <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke="currentColor" strokeWidth="1" className="text-border" />
      {vals.map((v, i) => {
        const bh = Math.abs(toY(v) - toY(0))
        const by = Math.min(toY(v), toY(0))
        return (
          <g key={i}>
            <rect x={PAD + i * colW + (colW - bw) / 2} y={by} width={bw} height={bh}
              fill={CHART_COLORS[i % CHART_COLORS.length]} rx="3" opacity="0.9" />
            <text x={PAD + i * colW + colW / 2} y={by - 3} textAnchor="middle" fontSize="9" fill="currentColor" className="text-foreground font-medium">{v}</text>
          </g>
        )
      })}
      {chart.labels?.map((l, i) => (
        <text key={i} x={PAD + i * colW + colW / 2} y={H - PAD + 14} textAnchor="middle" fontSize="9" fill="currentColor" className="text-muted-foreground">{l.slice(0, 8)}</text>
      ))}
    </svg>
  )
}

function MarkdownRenderer({ text }: { text: string }) {
  const lines = (text || '').split('\n')
  const elements: React.ReactNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line === undefined) { i++; continue }
    if (line.trim().startsWith('|') && lines[i + 1]?.trim().startsWith('|---')) {
      const headers = line.split('|').filter(Boolean).map(h => h.trim())
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i]?.trim().startsWith('|')) {
        const rowLine = lines[i]
        if (rowLine) {
          rows.push(rowLine.split('|').filter(Boolean).map(c => c.trim()))
        }
        i++
      }
      elements.push(
        <div key={`t${i}`} className="overflow-auto my-3 rounded-lg border border-border">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="bg-secondary/60 border-b border-border">
                {headers.map((h, j) => <th key={j} className="px-3 py-2 text-left text-primary font-semibold whitespace-nowrap">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className={ri % 2 === 0 ? 'bg-card' : 'bg-secondary/20'}>
                  {row.map((c, ci) => <td key={ci} className="px-3 py-1.5 text-foreground/90 whitespace-nowrap">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    } else {
      const escaped = line
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
      const inline = escaped
        .replace(/\*\*(.+?)\*\*/g, '<strong class="text-foreground font-semibold">$1</strong>')
        .replace(/`(.+?)`/g, '<code class="bg-muted px-1 py-0.5 rounded text-primary text-xs font-mono">$1</code>')
        .replace(/^### (.+)/, '<h3 class="text-sm font-bold text-foreground mt-3 mb-1">$1</h3>')
        .replace(/^## (.+)/, '<h2 class="text-base font-bold text-foreground mt-4 mb-1">$1</h2>')
        .replace(/^# (.+)/, '<h1 class="text-lg font-bold text-foreground mt-4 mb-2">$1</h1>')
        .replace(/^[-*] (.+)/, '<li class="ml-4 list-disc text-foreground/90 text-xs sm:text-sm">$1</li>')
      elements.push(
        <p key={`l${i}`} className="text-foreground/90 text-xs sm:text-sm leading-relaxed"
          dangerouslySetInnerHTML={{ __html: inline || '\u00a0' }} />
      )
      i++
    }
  }
  return <>{elements}</>
}

// Client-side CSV parser fallback
const QUICK_QUESTIONS = [
  'Show a statistical summary of all columns',
  'What are the top 5 highest values?',
  'Show correlations between numeric columns',
  'Identify any outliers in the data',
  'Create a pie chart of the first categorical column',
  'Generate a bar chart of the top 10 rows',
]

export default function DataAnalysisPage() {
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [question, setQuestion] = useState('')
  const [uploading, setUploading] = useState(false)
  const [analysing, setAnalysing] = useState(false)
  const [showPreview, setShowPreview] = useState(true)
  const [showStats, setShowStats] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const chatEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, analysing])

  const handleFile = useCallback(async (file: File) => {
    setError(null)
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('user_id', 'default')

      const data = await apiFetch('/api/data-analysis/upload', { method: 'POST', body: fd })
      if (!data?.success) throw new Error(data?.error || 'This file could not be read.')
      const source = { ...data.session, ...data }
      const sess: SessionInfo = {
        session_id: source.session_id,
        filename: source.filename || file.name,
        row_count: source.row_count ?? 0,
        column_count: source.column_count ?? 0,
        headers: source.headers ?? [],
        preview: source.preview ?? [],
        stats: source.stats ?? {},
      }

      setSession(sess)
      setMessages([{
        id: 'init',
        role: 'assistant',
        content: `**${sess.filename}** is ready: ${sess.row_count.toLocaleString()} rows and ${sess.column_count} columns. What would you like to know?`,
        timestamp: new Date(),
      }])
    } catch (e: unknown) {
      setError((e as Error).message)
    } finally {
      setUploading(false)
    }
  }, [])

  const sendQuestion = async () => {
    if (!question.trim() || !session || analysing) return
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: question.trim(), timestamp: new Date() }
    setMessages(prev => [...prev, userMsg])
    const q = question.trim()
    setQuestion('')
    setError(null)
    setAnalysing(true)

    try {
      const res = await apiFetch('/api/data-analysis/analyse', {
        method: 'POST',
        body: JSON.stringify({ session_id: session.session_id, question: q, user_id: 'default' }),
      })
      if (res && res.success && res.answer) {
        setMessages(prev => [...prev, { id: Date.now().toString() + 'a', role: 'assistant', content: res.answer, timestamp: new Date() }])
        return
      }
      throw new Error(res?.error || 'The agent did not answer.')
    } catch (e) {
      setQuestion(q)
      setError(e instanceof Error ? e.message : 'The agent did not answer.')
    } finally {
      setAnalysing(false)
    }
  }

  const clearSession = () => {
    if (session) apiFetch(`/api/data-analysis/session/${session.session_id}`, { method: 'DELETE' }).catch(() => {})
    setSession(null)
    setMessages([])
    setQuestion('')
    setError(null)
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6">
      <PageHeader
        title="Data analysis"
        description="Upload a spreadsheet, then ask questions or request charts."
        actions={session && (
          <Button variant="outline" onClick={clearSession} className="gap-2">
            <Trash2 className="h-4 w-4" /> Remove {session.filename}
          </Button>
        )}
      />

      {!session && (uploading ? (
        <div className="rounded-xl border border-border bg-card px-5 py-4"><Thinking label="Reading the file" /></div>
      ) : (
        <Dropzone
          accept={['.csv', '.xlsx', '.xls']}
          title="Drop a spreadsheet here, or choose one"
          hint="CSV or Excel"
          onFiles={(files) => files[0] && void handleFile(files[0])}
          onRejected={() => setError('Choose a CSV or Excel file.')}
          className="py-14"
        />
      ))}

      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">{error}</p>}

      {/* ── Analysis Layout ──────────────────────────────── */}
      {session && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Left Panel */}
          <div className="xl:col-span-2 space-y-4">
            {/* First rows */}
            <Card className="border-border">
              <CardHeader
                className="p-4 flex flex-row items-center justify-between space-y-0 cursor-pointer hover:bg-secondary/40 transition-colors"
                onClick={() => setShowPreview(v => !v)}
              >
                <div className="flex items-center gap-2">
                  <Table2 className="h-4 w-4 text-primary" />
                  <CardTitle className="text-xs sm:text-sm font-semibold">First rows</CardTitle>
                  <span className="text-xs text-muted-foreground font-normal">({session.row_count.toLocaleString()} × {session.column_count})</span>
                </div>
                {showPreview ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
              </CardHeader>
              {showPreview && (
                <CardContent className="p-0 border-t border-border">
                  <div className="overflow-auto max-h-[260px]">
                    <table className="min-w-full text-xs">
                      <thead className="sticky top-0 bg-secondary/80 border-b border-border">
                        <tr>{session.headers.map(h => <th key={h} className="px-3 py-2 text-left text-primary font-semibold whitespace-nowrap">{h}</th>)}</tr>
                      </thead>
                      <tbody>
                        {(session.preview ?? []).map((row, ri) => (
                          <tr key={ri} className={ri % 2 === 0 ? 'bg-card' : 'bg-secondary/20'}>
                            {row.map((cell, ci) => (
                              <td key={ci} className="px-3 py-1.5 text-foreground/90 whitespace-nowrap max-w-[120px] truncate">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              )}
            </Card>

            {/* Column Stats */}
            <Card className="border-border">
              <CardHeader
                className="p-4 flex flex-row items-center justify-between space-y-0 cursor-pointer hover:bg-secondary/40 transition-colors"
                onClick={() => setShowStats(v => !v)}
              >
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-primary" />
                  <CardTitle className="text-xs sm:text-sm font-semibold">Columns</CardTitle>
                </div>
                {showStats ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
              </CardHeader>
              {showStats && (
                <CardContent className="p-0 border-t border-border">
                  <div className="divide-y divide-border overflow-y-auto max-h-[320px]">
                    {Object.entries(session.stats ?? {}).map(([col, stat]) => (
                      <div key={col} className="px-4 py-3">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-semibold text-foreground truncate max-w-[160px]">{col}</span>
                          <Badge variant={stat.numeric ? 'default' : 'secondary'} className="text-xs font-normal px-2 py-0">
                            {stat.numeric ? 'numeric' : 'text'}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                          <span>Count: <strong className="text-foreground">{stat.count}</strong></span>
                          <span>Nulls: <strong className="text-foreground">{stat.nulls}</strong></span>
                          {stat.numeric && (
                            <>
                              <span>Min: <strong className="text-foreground">{stat.min}</strong></span>
                              <span>Max: <strong className="text-foreground">{stat.max}</strong></span>
                              <span>Mean: <strong className="text-foreground">{stat.mean}</strong></span>
                              <span>Sum: <strong className="text-foreground">{stat.sum}</strong></span>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              )}
            </Card>

            {/* Quick Questions */}
            <Card className="border-border">
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-sm font-semibold">Try asking</CardTitle>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-1.5">
                {QUICK_QUESTIONS.map(q => (
                  <Button
                    key={q}
                    variant="ghost"
                    onClick={() => setQuestion(q)}
                    disabled={analysing}
                    className="w-full justify-start text-xs h-auto py-2 px-2.5 whitespace-normal text-left font-normal text-muted-foreground hover:text-foreground hover:bg-secondary/60"
                  >
                    {q}
                  </Button>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Right Panel — Chat */}
          <Card className="flex min-h-[420px] flex-col border-border sm:min-h-[520px] xl:col-span-3 xl:min-h-[620px]">
            <CardHeader className="p-4 flex flex-row items-center gap-2 border-b border-border shrink-0 space-y-0">
              <CardTitle className="text-sm font-semibold">Questions</CardTitle>
            </CardHeader>

            {/* Messages */}
            <CardContent className="p-4 flex-1 overflow-y-auto space-y-4 max-h-[500px]">
              {messages.map(msg => (
                <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[88%] rounded-lg p-3 sm:p-4 text-xs sm:text-sm ${
                    msg.role === 'user'
                      ? 'border border-border bg-secondary text-foreground'
                      : 'text-foreground'
                  }`}>
                    {msg.role === 'assistant' ? (() => {
                      const { text, charts } = parseChartBlocks(msg.content)
                      const parts = text.split(/\[\[chart-(\d+)\]\]/)
                      return (
                        <>
                          {parts.map((part, pi) => {
                            const chartIdx = parseInt(part) - 1
                            if (!isNaN(chartIdx) && charts[chartIdx]) {
                              return (
                                <Card key={pi} className="my-3 border-border bg-card">
                                  <CardHeader className="p-3 pb-1">
                                    <CardTitle className="text-sm font-semibold">{charts[chartIdx].title}</CardTitle>
                                  </CardHeader>
                                  <CardContent className="p-3 pt-0">
                                    <MiniChart chart={charts[chartIdx]} />
                                  </CardContent>
                                </Card>
                              )
                            }
                            return <MarkdownRenderer key={pi} text={part} />
                          })}
                        </>
                      )
                    })() : (
                      <p className="leading-relaxed">{msg.content}</p>
                    )}
                    <p className={`text-xs mt-1.5 text-right text-muted-foreground`}>
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              ))}

              {analysing && <Thinking label="Working through the data" />}
              <div ref={chatEndRef} />
            </CardContent>

            {/* Chat Input */}
            <div className="p-4 border-t border-border shrink-0">
              <div className="flex items-center gap-2">
                <Input
                  className="flex-1 text-xs sm:text-sm"
                  placeholder="Ask about this file" aria-label="Question"
                  value={question}
                  onChange={e => setQuestion(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendQuestion() } }}
                  disabled={analysing}
                />
                <Button
                  onClick={sendQuestion}
                  disabled={!question.trim() || analysing}
                  size="icon"
                  className="shrink-0"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
