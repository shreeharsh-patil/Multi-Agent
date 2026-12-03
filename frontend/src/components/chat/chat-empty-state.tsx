'use client'

import { CloudSun, Code2, FileText, ImageIcon, Search, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const starters: Array<{ icon: LucideIcon; title: string; prompt: string }> = [
  { icon: Search, title: 'Research a topic', prompt: 'Research the latest progress in solid-state batteries and cite your sources' },
  { icon: ImageIcon, title: 'Create an image', prompt: 'Create an image of a lighthouse on a cliff at sunset, painted in watercolour' },
  { icon: FileText, title: 'Study from a file', prompt: 'Summarize my PDF and write five exam questions with answers' },
  { icon: Code2, title: 'Write code', prompt: 'Write a Python function for binary search and explain how it works' },
  { icon: Users, title: 'Use several agents', prompt: 'Research the best season to visit Goa, estimate a 4-day budget, and design a travel poster' },
  { icon: CloudSun, title: 'Check the weather', prompt: 'What is the weather in Mumbai right now?' },
]

export function ChatEmptyState({ name, onPick }: { name?: string; onPick: (prompt: string) => void }) {
  return (
    <div className="flex h-full w-full min-w-0 overflow-y-auto scrollbar-thin">
      <div className="m-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-balance text-2xl font-semibold text-foreground sm:text-[32px]">
          {name ? `What are we working on, ${name}?` : 'What are we working on?'}
        </h1>
        <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
          Ask a question or add a file or picture. The assistant picks the tools and specialists it needs.
        </p>
        <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
          {starters.map(({ icon: Icon, title, prompt }) => (
            <button
              key={title}
              type="button"
              onClick={() => onPick(prompt)}
              className="flex min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-3.5 text-left hover:border-primary/40 hover:bg-secondary"
            >
              <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-primary" strokeWidth={1.6} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{title}</span>
                <span className="mt-0.5 line-clamp-2 block text-[13px] leading-5 text-muted-foreground">{prompt}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
