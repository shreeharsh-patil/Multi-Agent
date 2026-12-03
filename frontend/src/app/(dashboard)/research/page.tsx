'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { ArrowLeft, Brain, BookOpen, Check, Download, FileText, Loader2, Search } from 'lucide-react'
import { EmptyState } from '@/components/flawik/empty-state'
import { RelativeTime } from '@/components/flawik/relative-time'
import { Thinking } from '@/components/flawik/thinking'
import { MarkdownRenderer } from '@/components/markdown-renderer'
import { MermaidWorkspace } from '@/components/mermaid-workspace'
import { PageHeader } from '@/components/page-header'
import { SavedItemsTable } from '@/components/saved-items-table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { downloadSecureFile } from '@/lib/download'

interface Report {
  id: string
  query: string
  content: string
  createdAt: string
}

export default function ResearchPage() {
  const [query, setQuery] = useState('')
  const [researching, setResearching] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [reports, setReports] = useState<Report[]>([])
  const [currentReport, setCurrentReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [studyBusy, setStudyBusy] = useState<'notes' | 'quiz' | null>(null)
  const [studyNotes, setStudyNotes] = useState<{ title: string; content: string } | null>(null)
  const [studyQuiz, setStudyQuiz] = useState<Array<{ question: string; answer: string; explanation: string }> | null>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  // Fetch existing reports from backend on mount
  const fetchReports = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.research.list()
      if (res.success && res.data) {
        setReports(res.data)
      } else {
        setError(res.error || 'Failed to load reports')
      }
    } catch {
      setError('Failed to load reports. Ensure the backend is running.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  const handleResearch = async () => {
    if (!query.trim() || researching) return
    setResearching(true)
    setCurrentReport(null)
    setError(null)

    try {
      const res = await api.research.deep(query)
      if (res.success && res.data) {
        const report = { id: res.data.id, query: res.data.query, content: res.data.content, createdAt: res.data.createdAt }
        setCurrentReport(report)
        setReports((prev) => [report, ...prev])
      } else {
        setError(res.error || 'Deep research failed')
      }
    } catch {
      setError('Failed to complete deep research. Ensure the backend is running.')
    } finally {
      setResearching(false)
      setQuery('')
    }
  }

  const openReport = (report: Report | null) => {
    setCurrentReport(report)
    setStudyNotes(null)
    setStudyQuiz(null)
  }

  const handleDelete = async (id: string) => {

    try {
      const res = await api.research.delete(id)
      if (!res.success) {
        setError(res.error || 'Failed to delete report')
        return
      }
      setReports((prev) => prev.filter((r) => r.id !== id))
      if (currentReport?.id === id) {
        setCurrentReport(null)
      }
    } catch {
      setError('Failed to delete report')
    }
  }

  const handleDownloadPdf = async () => {
    if (!currentReport) return
    setExportingPdf(true)
    try {
      const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8000'
      const response = await fetch(`${BACKEND_URL}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: currentReport.query,
          content: currentReport.content,
          polish: false,
        }),
      })
      if (response.ok) {
        const data = await response.json()
        const downloadUrl = data.data?.downloadUrl || data.downloadUrl
        if (downloadUrl) {
          await downloadSecureFile(downloadUrl, `${currentReport.query.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'research-report'}.pdf`)
          return
        }
      }
    } catch (err) {
      console.warn('Backend PDF generation failed, using print PDF fallback:', err)
    } finally {
      setExportingPdf(false)
    }

    const printWin = window.open('', '_blank')
    if (printWin) {
      printWin.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>${currentReport.query} — Research Report</title>
            <style>
              body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #26251e; line-height: 1.6; }
              h1 { font-size: 24px; border-bottom: 2px solid #e5e5e0; padding-bottom: 8px; margin-bottom: 24px; }
              h2 { font-size: 18px; margin-top: 24px; border-bottom: 1px solid #eee; padding-bottom: 4px; }
              h3 { font-size: 15px; margin-top: 18px; }
              pre { background: #f4f4f0; padding: 12px; border-radius: 6px; overflow-x: auto; font-family: monospace; }
              table { border-collapse: collapse; width: 100%; margin: 16px 0; }
              th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
              th { background-color: #f8f8f6; }
              code { background: #f4f4f0; padding: 2px 4px; border-radius: 4px; font-family: monospace; font-size: 13px; }
            </style>
          </head>
          <body>
            <h1>Research Report: ${currentReport.query}</h1>
            <div>${resultsRef.current?.innerHTML || currentReport.content}</div>
            <script>
              window.onload = function() { window.print(); }
            </script>
          </body>
        </html>
      `)
      printWin.document.close()
    }
  }

  const createStudyNotes = async () => {
    if (!currentReport || studyBusy) return
    setStudyBusy('notes')
    setError(null)
    try {
      const response = await api.study.notes({
        topic: currentReport.query,
        style: 'detailed',
        save_as_note: true,
      })
      if (response.success && response.data) {
        setStudyNotes({ title: response.data.title, content: response.data.content })
      } else setError(response.error || 'Could not create study notes')
    } catch {
      setError('Could not create study notes')
    } finally {
      setStudyBusy(null)
    }
  }

  const createStudyQuiz = async () => {
    if (!currentReport || studyBusy) return
    setStudyBusy('quiz')
    setError(null)
    try {
      const response = await api.study.quiz({ topic: currentReport.query, count: 5, blooms_level: 'all' })
      if (response.success && response.data) {
        setStudyQuiz(response.data.questions.map((question) => ({
          question: question.question,
          answer: question.correctAnswer,
          explanation: question.explanation,
        })))
      } else setError(response.error || 'Could not generate quiz')
    } catch {
      setError('Could not generate quiz')
    } finally {
      setStudyBusy(null)
    }
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5">
      {currentReport && !researching ? (
        <button type="button" onClick={() => openReport(null)} className="inline-flex h-9 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> All reports
        </button>
      ) : (
        <>
          <PageHeader title="Research" description="Ask a question. The agent searches the web, compares sources and writes a report." />
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void handleResearch()
            }}
          >
            <Input
              placeholder="What do you want to find out?"
              aria-label="Research question"
              className="h-11 flex-1 bg-card"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={researching}
            />
            <Button type="submit" disabled={researching || !query.trim()} className="h-11 gap-2 px-5">
              {researching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Research
            </Button>
          </form>
        </>
      )}

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
          {error}
          <Button variant="ghost" size="sm" onClick={() => setError(null)}>Dismiss</Button>
        </div>
      )}

      {researching && (
        <div className="rounded-xl border border-border bg-card px-5 py-4">
          <Thinking label="Searching the web and comparing sources" />
          <p className="mt-1.5 text-[13px] text-muted-foreground">This can take a few minutes. Keep this page open.</p>
        </div>
      )}

      {currentReport && !researching && (
        <div className="space-y-5">
          <article className="rounded-xl border border-border bg-card p-5 sm:p-8">
            <header className="mb-6 flex flex-col gap-3 border-b border-border pb-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-xl font-semibold text-foreground sm:text-2xl">{currentReport.query}</h1>
                <RelativeTime value={currentReport.createdAt} className="mt-1.5" />
              </div>
              <Button onClick={handleDownloadPdf} disabled={exportingPdf} variant="outline" size="sm" className="h-9 shrink-0 gap-2">
                {exportingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                Download PDF
              </Button>
            </header>
            <div ref={resultsRef}>
              <MarkdownRenderer content={currentReport.content} />
            </div>
          </article>
          <section className="rounded-xl border border-border bg-card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-[15px] font-semibold text-foreground">Study this report</h2>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" className="h-9 gap-2" onClick={createStudyNotes} disabled={studyBusy !== null}>
                    {studyBusy === 'notes' ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
                    Save study notes
                  </Button>
                  <Button variant="outline" size="sm" className="h-9 gap-2" onClick={createStudyQuiz} disabled={studyBusy !== null}>
                    {studyBusy === 'quiz' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}
                    Make a 5-question quiz
                  </Button>
                </div>
              </div>
              {studyNotes && (
                <div className="mt-4 border-t border-border pt-4">
                  <div className="mb-2 flex items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-[#1f8a65]" /> {studyNotes.title} saved to Notes</div>
                  <div className="max-h-[360px] overflow-y-auto rounded-lg bg-secondary/50 p-4"><MarkdownRenderer content={studyNotes.content} /></div>
                </div>
              )}
              {studyQuiz && (
                <div className="mt-4 space-y-3 border-t border-border pt-4">
                  {studyQuiz.map((item, index) => (
                    <details key={`${item.question}-${index}`} className="rounded-lg border border-border bg-secondary/40 p-3">
                      <summary className="cursor-pointer text-sm font-medium">{index + 1}. {item.question}</summary>
                      <div className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground"><p><span className="font-semibold text-foreground">Answer:</span> {item.answer}</p><p className="mt-2">{item.explanation}</p></div>
                    </details>
                  ))}
                </div>
              )}
          </section>
          <MermaidWorkspace content={currentReport.content} title="Research concept map" />
        </div>
      )}

      {!currentReport && !researching && (
        <>
          {!loading && reports.length === 0 ? (
            <EmptyState icon={FileText} title="No reports yet" description="Enter a topic above. The agent searches the web and writes a report with sources." />
          ) : (
            <SavedItemsTable
              items={reports.map((report) => ({ id: report.id, title: report.query, createdAt: report.createdAt }))}
              noun="report"
              loading={loading}
              onOpen={(id) => openReport(reports.find((report) => report.id === id) ?? null)}
              onDelete={handleDelete}
            />
          )}
        </>
      )}
    </div>
  )
}
