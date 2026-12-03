import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ActivityTimeline } from '@/components/chat/activity-timeline'
import { agentDisplayName, applyToolEvent, settleActivity, stageMessage } from '@/lib/chat-activity'
import { parseServerDate } from '@/lib/dates'

describe('chat tool activity', () => {
  it('tracks a tool from call to result', () => {
    const called = applyToolEvent([], 'tool_call', { id: '1', tool: 'generate_image', label: 'Creating an image', detail: 'a fox' })
    expect(called).toEqual([{ id: '1', tool: 'generate_image', label: 'Creating an image', detail: 'a fox', status: 'running' }])
    expect(applyToolEvent(called, 'tool_result', { id: '1', tool: 'generate_image', ok: true })[0]?.status).toBe('done')
    expect(applyToolEvent(called, 'tool_result', { id: '1', tool: 'generate_image', ok: false })[0]?.status).toBe('failed')
  })

  it('ignores events without an identity', () => {
    expect(applyToolEvent([], 'tool_call', {})).toEqual([])
  })

  it('leaves nothing running after the stream ends', () => {
    const steps = applyToolEvent([], 'tool_call', { id: '1', tool: 'calculator' })
    expect(settleActivity(steps, true)?.[0]?.status).toBe('done')
    expect(settleActivity(steps, false)?.[0]?.status).toBe('failed')
  })

  it('names agents for people and hides internal routing ids', () => {
    expect(agentDisplayName('boss_agent', [])).toBeUndefined()
    expect(agentDisplayName('coding', [{ id: 'coding', name: 'Coding Agent' }])).toBe('Coding Agent')
    expect(agentDisplayName('data-engineer', [])).toBe('Data Engineer')
    expect(stageMessage('reading_sources')).toBe('Reading sources')
    expect(stageMessage('complete')).toBeUndefined()
  })

  it('shows steps while working and a summary afterwards', () => {
    const steps = applyToolEvent([], 'tool_call', { id: '1', tool: 'consult_specialists', label: 'Consulting specialists' })
    expect(renderToStaticMarkup(<ActivityTimeline steps={steps} active hasContent={false} />)).toContain('Consulting specialists')
    const finished = renderToStaticMarkup(<ActivityTimeline steps={settleActivity(steps, true)} active={false} hasContent />)
    expect(finished).toContain('1 step')
    expect(finished).not.toContain('Consulting specialists')
  })
})

describe('server dates', () => {
  it('reads times without a zone as UTC', () => {
    expect(parseServerDate('2026-12-30T10:00:00')?.toISOString()).toBe('2026-12-30T10:00:00.000Z')
    expect(parseServerDate('2026-12-30T10:00:00+05:30')?.toISOString()).toBe('2026-12-30T04:30:00.000Z')
    expect(parseServerDate('nonsense')).toBeNull()
  })
})
