'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MAX_ANSWER_CHARS,
  MAX_HISTORY_MESSAGES,
  type AssistantEvent,
  type ChatMessage,
} from '@/lib/assistant/types'

export interface AssistantTurn {
  id: number
  question: string
  answer: string
  error: string | null
}

const GENERIC_ERROR = 'The assistant could not be reached. Please try again.'

/** Earlier turns the model should remember. Failed turns are left out. */
function toHistory(turns: AssistantTurn[]): ChatMessage[] {
  return turns
    .filter((turn) => turn.answer && !turn.error)
    .flatMap((turn): ChatMessage[] => [
      { role: 'user', content: turn.question },
      { role: 'assistant', content: turn.answer.slice(0, MAX_ANSWER_CHARS) },
    ])
    .slice(-(MAX_HISTORY_MESSAGES - 1))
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

/** Chat state for the assistant. Kept in memory only, so a reload starts over. */
export function useAssistantChat() {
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
      setTurns((all) => [...all, { id, question, answer: '', error: null }])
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
          else {
            update(() => ({ answer: '' }))
            setActivity(event.label)
          }
        }
      } catch {
        if (!controller.signal.aborted) update(() => ({ error: GENERIC_ERROR }))
      } finally {
        if (request.current === controller) {
          request.current = null
          setActivity(null)
        }
      }
    },
    [turns],
  )

  const clear = useCallback(() => {
    stop()
    setTurns([])
  }, [stop])

  return { turns, activity, ask, stop, clear }
}
