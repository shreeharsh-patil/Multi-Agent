'use client'

import { useState, useEffect, useCallback } from 'react'
import { ArrowLeft, Calendar, Loader2 } from 'lucide-react'
import { EmptyState } from '@/components/flawik/empty-state'
import { RelativeTime } from '@/components/flawik/relative-time'
import { Thinking } from '@/components/flawik/thinking'
import { MarkdownRenderer } from '@/components/markdown-renderer'
import { PageHeader } from '@/components/page-header'
import { SavedItemsTable } from '@/components/saved-items-table'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'

interface Plan {
  id: string
  title: string
  content: string
  createdAt: string
}

export default function PlannerPage() {
  const [taskInput, setTaskInput] = useState('')
  const [planning, setPlanning] = useState(false)
  const [plans, setPlans] = useState<Plan[]>([])
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  // Fetch existing plans from backend on mount
  const fetchPlans = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.planner.list()
      if (res.success && res.data) {
        setPlans(res.data)
      } else {
        setError(res.error || 'Failed to load plans')
      }
    } catch {
      setError('Failed to load plans. Ensure the backend is running.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchPlans()
  }, [fetchPlans])

  const handleCreatePlan = async () => {
    if (!taskInput.trim() || planning) return
    setPlanning(true)
    setError(null)

    try {
      const res = await api.chat.send({
        message: `I need to plan and manage the following task/request: ${taskInput}

Please respond with:
1. A clear breakdown of tasks needed
2. Suggested priority (High/Medium/Low) for each task
3. Estimated timeline
4. Any dependencies or prerequisites

Format the response with clear sections and bullet points.`,
        agent_id: 'planner',
      })

      if (res.success && res.data) {
        const content = res.data.output

        // Persist to backend
        const createRes = await api.planner.create({ title: taskInput, content })
        if (createRes.success && createRes.data) {
          setCurrentPlan(createRes.data)
          setPlans((prev) => [createRes.data!, ...prev])
        } else {
          // Save locally even if persistence fails
          const localPlan: Plan = {
            id: crypto.randomUUID(),
            title: taskInput,
            content,
            createdAt: new Date().toISOString(),
          }
          setCurrentPlan(localPlan)
          setPlans((prev) => [localPlan, ...prev])
        }
        setTaskInput('')
      } else {
        setError(res.error || 'Planning failed')
      }
    } catch (e) {
      setError('Failed to connect to planner. Ensure the backend is running.')
    } finally {
      setPlanning(false)
    }
  }

  const handleDelete = async (id: string) => {
    try {
      const res = await api.planner.delete(id)
      if (!res.success) {
        setError(res.error || 'Failed to delete plan')
        return
      }
      setPlans((prev) => prev.filter((p) => p.id !== id))
    } catch {
      setError('Failed to delete plan')
    }
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5">
      {currentPlan && !planning ? (
        <>
          <button type="button" onClick={() => setCurrentPlan(null)} className="inline-flex h-9 items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> All plans
          </button>
          <article className="rounded-xl border border-border bg-card p-5 sm:p-8">
            <header className="mb-6 border-b border-border pb-5">
              <h1 className="text-xl font-semibold text-foreground sm:text-2xl">{currentPlan.title}</h1>
              <RelativeTime value={currentPlan.createdAt} className="mt-1.5" />
            </header>
            <MarkdownRenderer content={currentPlan.content} />
          </article>
        </>
      ) : (
        <>
          <PageHeader title="Planner" description="Describe a goal and get a plan with tasks, priorities and a timeline." />
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void handleCreatePlan()
            }}
          >
            <Input
              placeholder="What do you need to get done?"
              aria-label="Goal"
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              disabled={planning}
              className="h-11 flex-1 bg-card"
            />
            <Button type="submit" disabled={planning || !taskInput.trim()} className="h-11 gap-2 px-5">
              {planning && <Loader2 className="h-4 w-4 animate-spin" />}
              Make plan
            </Button>
          </form>

          {error && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
              {error}
              <Button variant="ghost" size="sm" onClick={() => setError(null)}>Dismiss</Button>
            </div>
          )}

          {planning ? (
            <div className="rounded-xl border border-border bg-card px-5 py-4">
              <Thinking label="Breaking the goal into tasks" />
            </div>
          ) : !loading && plans.length === 0 ? (
            <EmptyState icon={Calendar} title="No plans yet" description="Your saved plans will be listed here." />
          ) : (
            <SavedItemsTable
              items={plans}
              noun="plan"
              loading={loading}
              onOpen={(id) => setCurrentPlan(plans.find((plan) => plan.id === id) ?? null)}
              onDelete={handleDelete}
            />
          )}
        </>
      )}
    </div>
  )
}
