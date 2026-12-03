'use client'

import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

interface CodeBlockProps {
  code: string
  language?: string
}

export function CodeBlock({ code, language }: CodeBlockProps) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="my-3 max-w-full overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex h-9 items-center justify-between border-b border-border bg-secondary pl-3 pr-1">
        <span className="text-xs text-muted-foreground">{language || 'text'}</span>
        <button
          type="button"
          onClick={copy}
          className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-[#1f8a65]" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 scrollbar-thin">
        <code className="font-mono text-[13px] leading-6 text-foreground">{code}</code>
      </pre>
    </div>
  )
}
