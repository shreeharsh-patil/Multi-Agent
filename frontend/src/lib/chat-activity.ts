/** sessionStorage key for a question typed on Home and sent by the chat page. */
export const QUEUED_PROMPT_KEY = 'agentic:queued-prompt'

/** Progress shown under an assistant message while the backend works on it. */
export interface ActivityStep {
  id: string
  tool: string
  label: string
  detail?: string
  status: 'running' | 'done' | 'failed'
}

interface ToolEventData {
  id?: unknown
  tool?: unknown
  label?: unknown
  detail?: unknown
  ok?: unknown
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** Apply one `tool_call` / `tool_result` event from the chat stream. */
export function applyToolEvent(steps: ActivityStep[], event: string, data: ToolEventData): ActivityStep[] {
  const tool = text(data.tool)
  const id = text(data.id) || tool
  if (!id) return steps
  const label = text(data.label) || tool.replace(/_/g, ' ')

  if (event === 'tool_call') {
    const step: ActivityStep = { id, tool, label, detail: text(data.detail) || undefined, status: 'running' }
    return steps.some((item) => item.id === id)
      ? steps.map((item) => (item.id === id ? step : item))
      : [...steps, step]
  }
  if (event === 'tool_result') {
    const status = data.ok === false ? 'failed' : 'done'
    return steps.some((item) => item.id === id)
      ? steps.map((item) => (item.id === id ? { ...item, status } : item))
      : [...steps, { id, tool, label, status }]
  }
  return steps
}

/** Nothing can still be running once the stream has ended. */
export function settleActivity(steps: ActivityStep[] | undefined, completed: boolean): ActivityStep[] | undefined {
  if (!steps?.some((step) => step.status === 'running')) return steps
  return steps.map((step) => (step.status === 'running' ? { ...step, status: completed ? 'done' : 'failed' } : step))
}

const STAGE_MESSAGES: Record<string, string> = {
  searching: 'Searching the web',
  reading_sources: 'Reading sources',
  synthesizing: 'Writing the answer',
}

/** Friendly status for stage events; unknown events return undefined. */
export function stageMessage(event: string): string | undefined {
  return STAGE_MESSAGES[event]
}

const INTERNAL_AGENTS = new Set(['', 'auto', 'boss', 'boss_agent', 'bossagent', 'orchestrator', 'adk', 'general'])

/** Human name for an agent id, or undefined when it is only internal routing. */
export function agentDisplayName(id: string | undefined, known: Array<{ id: string; name: string }>): string | undefined {
  const value = (id || '').trim()
  if (INTERNAL_AGENTS.has(value.toLowerCase())) return undefined
  const match = known.find((agent) => agent.id === value)
  if (match) return match.name
  return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}
