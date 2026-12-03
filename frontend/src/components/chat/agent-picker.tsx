'use client'

import { useMemo, useState } from 'react'
import { Bot, Check, ChevronDown, Search, Sparkles } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

interface AgentOption {
  id: string
  name: string
}

interface AgentPickerProps {
  agents: AgentOption[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
}

export function AgentPicker({ agents, value, onChange, disabled }: AgentPickerProps) {
  const [query, setQuery] = useState('')
  const selected = agents.find((agent) => agent.id === value)
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase()
    return term ? agents.filter((agent) => agent.name.toLowerCase().includes(term)) : agents
  }, [agents, query])

  return (
    <DropdownMenu onOpenChange={() => setQuery('')}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Agent: ${selected?.name || 'Auto'}. Change agent`}
          className="flex h-9 min-w-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-50"
        >
          {value === 'auto' ? <Sparkles className="h-4 w-4 shrink-0 text-primary" /> : <Bot className="h-4 w-4 shrink-0 text-primary" />}
          <span className="truncate">{selected?.name || 'Auto'}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-72 border-border bg-card">
        <label className="flex items-center gap-2 border-b border-border px-2.5 pb-1.5 pt-1">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            // Keep the menu's own type-ahead from stealing the keystrokes.
            onKeyDown={(event) => { if (!['Escape', 'ArrowDown', 'Tab'].includes(event.key)) event.stopPropagation() }}
            placeholder="Find an agent"
            aria-label="Find an agent"
            className="h-8 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
          />
        </label>
        <div className="max-h-64 overflow-y-auto pt-1 scrollbar-thin">
          {visible.map((agent) => (
            <DropdownMenuItem
              key={agent.id}
              onSelect={() => onChange(agent.id)}
              className="min-h-9 gap-2 text-sm focus:bg-secondary focus:text-foreground"
            >
              <span className="min-w-0 flex-1 truncate">{agent.name}</span>
              {agent.id === value && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </DropdownMenuItem>
          ))}
          {!visible.length && <p className="px-2.5 py-4 text-center text-[13px] text-muted-foreground">No agent matches that name.</p>}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
