'use client'

import { useState } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { StatusBadge } from '@/components/flawik/status-badge'
import { cn } from '@/lib/utils'

export interface AgentLane {
  id: string
  name: string
  task: string
  icon: LucideIcon
  status: 'idle' | 'running' | 'completed'
  output?: string
}

/** One lane per agent, in working order. Adapted from Flawik "AI Agent Lanes" (MIT). */
export function AgentLanes({ lanes }: { lanes: AgentLane[] }) {
  // A lane opens by itself while its agent is writing, until the user decides.
  const [choice, setChoice] = useState<Record<string, boolean>>({})

  return (
    <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {lanes.map((lane) => {
        const Icon = lane.icon
        const open = Boolean(lane.output) && (choice[lane.id] ?? lane.status === 'running')
        return (
          <li key={lane.id}>
            <button
              type="button"
              disabled={!lane.output}
              aria-expanded={open}
              onClick={() => setChoice((previous) => ({ ...previous, [lane.id]: !open }))}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left enabled:hover:bg-secondary"
            >
              <Icon className={cn('h-[18px] w-[18px] shrink-0', lane.status === 'running' ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground">{lane.name}</span>
                <span className="block text-[13px] text-muted-foreground">{lane.task}</span>
              </span>
              {lane.status !== 'idle' && (
                <StatusBadge tone={lane.status === 'running' ? 'busy' : 'ok'}>{lane.status === 'running' ? 'Working' : 'Done'}</StatusBadge>
              )}
              {lane.output && <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />}
            </button>
            {open && (
              <div className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words border-t border-border bg-background px-4 py-3 text-sm leading-6 text-foreground sm:pl-[46px]">
                {lane.output}
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
