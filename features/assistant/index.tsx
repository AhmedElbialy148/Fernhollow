'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowUp, MessageCircle, Mic, Plus, Square, Workflow } from 'lucide-react'
import RightSlider from '@/components/design/right-slider'
import { MAX_QUESTION_CHARS } from '@/lib/assistant/types'
import { DEMO_MODE } from '@/lib/demo'
import { useAppSelector } from '@/lib/store/hooks'
import { isInternal } from '@/lib/utils'
import AnswerMarkdown from './answer-markdown'
import ChangeCard from './change-card'
import GraphView from './graph-view'
import StarterQuestions from './starter-questions'
import { useAssistantChat, type AssistantTurn } from './use-assistant-chat'
import { useSpeechInput } from './use-speech-input'

/**
 * Chat button and panel, available on every signed-in page.
 *
 * @param onDataChanged - called after the user confirmed a change and it was saved
 */
export default function Assistant({ onDataChanged }: { onDataChanged: () => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [view, setView] = useState<'chat' | 'graph'>('chat')
  /** The chat endpoint applies the same rule before it sends any steps. */
  const isStaff = isInternal(useAppSelector((state) => state.user.user))
  const canSeeGraph = DEMO_MODE || isStaff
  const { turns, activity, ask, decide, stop, clear } = useAssistantChat(onDataChanged)
  /** What was typed before listening started. Speech is added after it. */
  const typedDraft = useRef('')
  const speech = useSpeechInput((text) =>
    setDraft([typedDraft.current, text.trim()].filter(Boolean).join(' ').slice(0, MAX_QUESTION_CHARS)),
  )
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [turns, activity, view])

  const toggleSpeech = () => {
    if (speech.isListening) return speech.stop()
    typedDraft.current = draft.trim()
    speech.start()
  }

  const close = () => {
    speech.stop()
    setIsOpen(false)
    openButtonRef.current?.focus()
  }

  const send = (text: string) => {
    const question = text.trim()
    if (!question || activity) return
    speech.stop()
    setDraft('')
    void ask(question)
  }

  const startNewChat = () => {
    speech.stop()
    clear()
    setDraft('')
    inputRef.current?.focus()
  }

  const renderChanges = (turn: AssistantTurn) =>
    turn.changes.map((item) => (
      <ChangeCard
        key={item.change.id}
        item={item}
        onDecide={(isConfirmed) => {
          void decide(item.change, isConfirmed)
          inputRef.current?.focus()
        }}
      />
    ))

  return (
    <div className='print:hidden' onKeyDown={(e) => e.key === 'Escape' && isOpen && close()}>
      <button
        ref={openButtonRef}
        type='button'
        onClick={() => setIsOpen(true)}
        aria-expanded={isOpen}
        className='fixed bottom-4 right-4 z-[60] flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-medium text-primary-foreground shadow-lg transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
      >
        <MessageCircle size={18} aria-hidden />
        Ask a question
      </button>

      <RightSlider
        isOpen={isOpen}
        onClose={close}
        header='Assistant'
        subHeader='Ask about your data'
        headerActions={
          turns.length > 0
            ? [{ icon: Plus, onClick: startNewChat, ariaLabel: 'New chat', title: 'New chat' }]
            : undefined
        }
      >
        {isOpen && (
          <div className='flex min-h-full flex-col text-sm'>
            {canSeeGraph && (
              <div role='group' aria-label='View' className='sticky top-0 z-10 flex gap-1 border-b border-border bg-background p-2'>
                {(['chat', 'graph'] as const).map((name) => (
                  <button
                    key={name}
                    type='button'
                    aria-pressed={view === name}
                    onClick={() => setView(name)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      view === name ? 'bg-foreground/10' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {name === 'chat' ? <MessageCircle size={14} aria-hidden /> : <Workflow size={14} aria-hidden />}
                    {name === 'chat' ? 'Chat' : 'Graph'}
                  </button>
                ))}
              </div>
            )}

            {canSeeGraph && view === 'graph' && (
              <GraphView turns={turns} isRunning={activity !== null} renderChanges={renderChanges} />
            )}

            <div
              hidden={canSeeGraph && view === 'graph'}
              className='flex-1 space-y-6 p-4'
              role='log'
              aria-live='polite'
              aria-busy={activity !== null}
            >
              {turns.length === 0 && <StarterQuestions onPick={send} />}

              {turns.map((turn, index) => {
                const isRunning = activity !== null && index === turns.length - 1
                return (
                  <div key={turn.id} className='space-y-3'>
                    <p className='ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-tertiary/15 px-3 py-2'>
                      {turn.question}
                    </p>
                    {/* Above the answer, so that the buttons do not move while it is being written. */}
                    {renderChanges(turn)}
                    {turn.answer && (
                      <div className='break-words leading-relaxed'>
                        <AnswerMarkdown text={turn.answer} />
                      </div>
                    )}
                    {isRunning && !turn.answer && (
                      <p className='animate-pulse text-muted-foreground motion-reduce:animate-none'>{activity}…</p>
                    )}
                    {turn.error && <p className='text-destructive-accent'>{turn.error}</p>}
                    {!isRunning && !turn.answer && !turn.error && turn.changes.length === 0 && (
                      <p className='text-muted-foreground'>Stopped.</p>
                    )}
                  </div>
                )
              })}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault()
                send(draft)
              }}
              className='sticky bottom-0 border-t border-border bg-background p-3'
            >
              <div className='flex items-end gap-2 rounded-lg border border-input p-2 focus-within:ring-1 focus-within:ring-ring'>
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => {
                    speech.stop()
                    setDraft(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      send(draft)
                    }
                  }}
                  rows={2}
                  maxLength={MAX_QUESTION_CHARS}
                  aria-label='Your question'
                  placeholder={speech.isListening ? 'Listening…' : 'Ask a question'}
                  className='flex-1 resize-none bg-transparent px-1 outline-none placeholder:text-muted-foreground'
                />
                {speech.isSupported && (
                  <button
                    type='button'
                    onClick={toggleSpeech}
                    aria-pressed={speech.isListening}
                    aria-label='Speak your question'
                    title={speech.isListening ? 'Stop listening' : 'Speak your question'}
                    className={`rounded-md p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      speech.isListening
                        ? 'animate-pulse bg-destructive-accent/15 text-destructive-accent motion-reduce:animate-none'
                        : 'text-muted-foreground hover:bg-foreground/10 hover:text-foreground'
                    }`}
                  >
                    <Mic size={16} aria-hidden />
                  </button>
                )}
                <button
                  type={activity ? 'button' : 'submit'}
                  onClick={activity ? stop : undefined}
                  disabled={!activity && !draft.trim()}
                  aria-label={activity ? 'Stop' : 'Send'}
                  className='rounded-md bg-primary p-2 text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40'
                >
                  {activity ? <Square size={16} aria-hidden /> : <ArrowUp size={16} aria-hidden />}
                </button>
              </div>
              {speech.error && (
                <p role='alert' className='mt-2 text-xs text-destructive-accent'>
                  {speech.error}
                </p>
              )}
              <p className='mt-2 text-xs text-muted-foreground'>
                Answers come from AI and can be wrong. Check figures on the page before relying on them.
              </p>
            </form>
          </div>
        )}
      </RightSlider>
    </div>
  )
}
