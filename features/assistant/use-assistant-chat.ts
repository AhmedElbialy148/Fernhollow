'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MAX_ANSWER_CHARS,
  MAX_CHANGE_TITLE_CHARS,
  MAX_CHANGES_PER_ANSWER,
  MAX_HISTORY_MESSAGES,
  type AssistantEvent,
  type ChangeOutcome,
  type ChatMessage,
  type ProposedChange,
  type TraceStep,
} from '@/lib/assistant/types'

export interface TurnChange {
  change: ProposedChange
  status: ChangeOutcome['status'] | 'saving'
  recordId?: string
  error?: string
}

export interface AssistantTurn {
  id: number
  question: string
  answer: string
  changes: TurnChange[]
  /** What the assistant's graph did, in order. Empty for users who may not see it. */
  steps: TraceStep[]
  error: string | null
}

const GENERIC_ERROR = 'The assistant could not be reached. Please try again.'

/** Earlier turns the model should remember. Failed turns are left out, unless they proposed a change. */
function toHistory(turns: AssistantTurn[]): ChatMessage[] {
  return turns
    .filter((turn) => (turn.answer && !turn.error) || turn.changes.length > 0)
    .flatMap((turn): ChatMessage[] => [
      { role: 'user', content: turn.question },
      {
        role: 'assistant',
        content: turn.answer.slice(0, MAX_ANSWER_CHARS) || 'Please check the card.',
        changes: turn.changes.slice(0, MAX_CHANGES_PER_ANSWER).map(({ change, status, recordId }) => ({
          title: change.title.slice(0, MAX_CHANGE_TITLE_CHARS),
          status: status === 'saving' ? 'waiting' : status,
          recordId,
        })),
      },
    ])
    .slice(-(MAX_HISTORY_MESSAGES - 1))
}

/** Add a step that started, or replace it when it finished. */
function withStep(steps: TraceStep[], step: TraceStep): TraceStep[] {
  const isKnown = steps.some((s) => s.id === step.id)
  return isKnown ? steps.map((s) => (s.id === step.id ? step : s)) : [...steps, step]
}

async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AssistantEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) if (line) yield JSON.parse(line) as AssistantEvent
  }
}

/** Send a confirmed change to the API, the same way the app's own forms do. */
async function saveChange({ request }: ProposedChange): Promise<Pick<TurnChange, 'status' | 'recordId' | 'error'>> {
  let response: Response
  try {
    response = await fetch(request.path, {
      method: request.method,
      headers: { 'Content-Type': 'application/json' },
      body: request.body && JSON.stringify(request.body),
    })
  } catch {
    return { status: 'failed', error: 'The connection was lost. Check the page to see whether this was saved.' }
  }
  const data = await response.json().catch(() => null)
  if (response.ok) {
    const record = Array.isArray(data?.data) ? data.data[0] : data
    return { status: 'saved', recordId: record?.id }
  }
  const message: string = data?.error ?? ''
  if (message.includes('foreign key')) return { status: 'failed', error: 'Other records still use this one.' }
  return { status: 'failed', error: response.status < 500 && message ? message : 'This could not be saved.' }
}

/**
 * Chat state for the assistant. Kept in memory only, so a reload starts over.
 *
 * @param onDataChanged - called after a confirmed change was saved
 */
export function useAssistantChat(onDataChanged: () => void) {
  const [turns, setTurns] = useState<AssistantTurn[]>([])
  /** What the assistant is doing now, or null when it is idle. */
  const [activity, setActivity] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const nextId = useRef(1)

  const stop = useCallback(() => {
    request.current?.abort()
    request.current = null
    setActivity(null)
  }, [])

  useEffect(() => stop, [stop])

  const ask = useCallback(
    async (question: string) => {
      if (request.current) return
      const controller = new AbortController()
      request.current = controller
      const id = nextId.current++
      const update = (change: (turn: AssistantTurn) => Partial<AssistantTurn>) =>
        setTurns((all) => all.map((turn) => (turn.id === id ? { ...turn, ...change(turn) } : turn)))

      const messages: ChatMessage[] = [...toHistory(turns), { role: 'user', content: question }]
      setTurns((all) => [...all, { id, question, answer: '', changes: [], steps: [], error: null }])
      setActivity('Thinking')

      try {
        const response = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages }),
          signal: controller.signal,
        })
        const isStream = response.headers.get('content-type')?.includes('ndjson')
        if (!response.ok || !isStream || !response.body) {
          const data = await response.json().catch(() => null)
          update(() => ({
            error:
              response.status === 429
                ? "You've reached the message limit for now. Please try again later."
                : (data?.error ?? GENERIC_ERROR),
          }))
          return
        }
        for await (const event of readEvents(response.body)) {
          if (event.type === 'text') update((turn) => ({ answer: turn.answer + event.text }))
          else if (event.type === 'error') update(() => ({ error: event.message }))
          else if (event.type === 'change')
            update((turn) => ({ changes: [...turn.changes, { change: event.change, status: 'waiting' }] }))
          else if (event.type === 'step') update((turn) => ({ steps: withStep(turn.steps, event.step) }))
          else {
            update(() => ({ answer: '' }))
            setActivity(event.label)
          }
        }
      } catch {
        if (!controller.signal.aborted) update(() => ({ error: GENERIC_ERROR }))
      } finally {
        // Nodes still running when the turn ended were stopped or cut off.
        update((turn) => ({
          steps: turn.steps.map((step) => (step.status === 'running' ? { ...step, status: 'stopped' } : step)),
        }))
        if (request.current === controller) {
          request.current = null
          setActivity(null)
        }
      }
    },
    [turns],
  )

  const decide = useCallback(
    async (change: ProposedChange, isConfirmed: boolean) => {
      const update = (result: Partial<TurnChange>) =>
        setTurns((all) =>
          all.map((turn) => ({
            ...turn,
            changes: turn.changes.map((c) => (c.change.id === change.id ? { ...c, ...result } : c)),
          })),
        )
      if (!isConfirmed) return update({ status: 'cancelled' })
      update({ status: 'saving' })
      const result = await saveChange(change)
      update(result)
      if (result.status === 'saved') onDataChanged()
    },
    [onDataChanged],
  )

  const clear = useCallback(() => {
    stop()
    setTurns([])
  }, [stop])

  return { turns, activity, ask, decide, stop, clear }
}
