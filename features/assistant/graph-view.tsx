'use client'

import React, { useRef, useState } from 'react'
import { Check, ChevronRight, CircleDashed, CircleSlash, Hand, LoaderCircle, X, type LucideIcon } from 'lucide-react'
import type { TraceStep } from '@/lib/assistant/types'
import { formatDuration, GRAPH_WIDTH, layoutGraph, NODE_HEIGHT, type GraphEdge, type NodeStatus } from './graph-layout'
import type { AssistantTurn } from './use-assistant-chat'

const STATUS: Record<NodeStatus, { icon: LucideIcon; text: string; node: string; iconClass: string }> = {
  idle: { icon: CircleDashed, text: 'not run', node: 'border-dashed border-border text-muted-foreground', iconClass: '' },
  running: {
    icon: LoaderCircle,
    text: 'running',
    node: 'border-tertiary bg-tertiary/15 shadow-[0_0_16px_0_hsl(var(--tertiary)/0.5)]',
    iconClass: 'text-tertiary motion-safe:animate-spin',
  },
  waiting: { icon: Hand, text: 'waiting for you', node: 'border-tertiary bg-tertiary/10', iconClass: 'text-tertiary' },
  done: { icon: Check, text: 'done', node: 'border-foreground/30', iconClass: 'text-tertiary' },
  failed: { icon: X, text: 'failed', node: 'border-destructive-accent/60', iconClass: 'text-destructive-accent' },
  stopped: { icon: CircleSlash, text: 'stopped', node: 'border-border text-muted-foreground', iconClass: '' },
}

const EDGE_CLASS: Record<GraphEdge['status'], string> = {
  idle: 'text-border',
  running: 'text-tertiary',
  done: 'text-foreground/40',
}

const HEAD_PATH = { down: 'l -4 -6 m 4 6 l 4 -6', right: 'l -6 -4 m 6 4 l -6 4', left: 'l 6 -4 m -6 4 l 6 4' }

function StatusIcon({ status, size = 14 }: { status: NodeStatus; size?: number }) {
  const { icon: Icon, text, iconClass } = STATUS[status]
  return (
    <>
      <Icon size={size} className={`shrink-0 ${iconClass}`} aria-hidden />
      <span className='sr-only'>{text}</span>
    </>
  )
}

/** Indents JSON. Shortened results are no longer valid JSON and stay as they are. */
function readable(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

function StepDetail({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <p className='mb-1 text-xs text-muted-foreground'>{title}</p>
      <pre className='max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-md bg-foreground/5 p-2 text-xs'>
        {readable(text)}
      </pre>
    </div>
  )
}

function StepRow({ step, isOpen, onToggle }: { step: TraceStep; isOpen: boolean; onToggle: () => void }) {
  return (
    <li id={`step-${step.id}`}>
      <button
        type='button'
        onClick={onToggle}
        aria-expanded={isOpen}
        className='flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      >
        <StatusIcon status={step.status} />
        <span className='min-w-0 flex-1 truncate'>{step.label}</span>
        {step.ms !== undefined && (
          <span className='text-xs tabular-nums text-muted-foreground'>{formatDuration(step.ms)}</span>
        )}
        <ChevronRight size={14} className={`shrink-0 text-muted-foreground ${isOpen ? 'rotate-90' : ''}`} aria-hidden />
      </button>
      {isOpen && (
        <div className='space-y-3 py-2 pl-8 pr-2'>
          {step.input && <StepDetail title={`Sent to ${step.name}`} text={step.input} />}
          {step.output && <StepDetail title={step.kind === 'model' ? 'Reply' : 'Returned'} text={step.output} />}
          {!step.input && !step.output && (
            <p className='text-xs text-muted-foreground'>
              {step.status === 'running' ? 'Still running.' : 'Nothing was returned.'}
            </p>
          )}
        </div>
      )}
    </li>
  )
}

/** The assistant's LangGraph run for one question, live while it runs. */
export default function GraphView({
  turns,
  isRunning,
  renderChanges,
}: {
  turns: AssistantTurn[]
  isRunning: boolean
  /** The cards to confirm, so that a change can be finished from here too. */
  renderChanges: (turn: AssistantTurn) => React.ReactNode
}) {
  /** An earlier question picked by the user, and how many there were then: a new one takes over. */
  const [picked, setPicked] = useState<{ id: number; count: number } | null>(null)
  const [openStepId, setOpenStepId] = useState<string | null>(null)
  const listRef = useRef<HTMLOListElement>(null)

  const latest = turns.at(-1)
  const turn = (picked?.count === turns.length && turns.find((t) => t.id === picked.id)) || latest
  const { nodes, edges, height } = layoutGraph(turn, isRunning && turn === latest)

  const openStep = (id: string) => {
    setOpenStepId(id)
    requestAnimationFrame(() =>
      listRef.current?.querySelector(`#step-${CSS.escape(id)}`)?.scrollIntoView({ block: 'nearest' }),
    )
  }

  return (
    <div className='flex-1 space-y-5 p-4'>
      {turns.length > 1 ? (
        <select
          aria-label='Question to show'
          value={turn?.id}
          onChange={(e) => setPicked({ id: Number(e.target.value), count: turns.length })}
          className='w-full truncate rounded-md border border-input bg-background px-2 py-1.5'
        >
          {turns.map((t) => (
            <option key={t.id} value={t.id}>
              {t.question}
            </option>
          ))}
        </select>
      ) : (
        <p className='break-words text-center text-muted-foreground'>
          {turn?.question ?? 'Ask something to watch the graph run.'}
        </p>
      )}

      <div className='overflow-x-auto p-1'>
        <div className='relative mx-auto' style={{ width: GRAPH_WIDTH, height }}>
          <svg width={GRAPH_WIDTH} height={height} className='absolute inset-0 overflow-visible' aria-hidden>
            {edges.map((edge) => (
              <g key={edge.id} className={EDGE_CLASS[edge.status]} fill='none' stroke='currentColor' strokeWidth={1.5}>
                <path d={edge.path} className={edge.status === 'running' ? 'graph-edge-running' : undefined} />
                {edge.heads.map((head) => (
                  <path key={head.to} d={`M ${head.x} ${head.y} ${HEAD_PATH[head.to]}`} />
                ))}
              </g>
            ))}
          </svg>
          {nodes.map((node) => {
            const content = (
              <>
                <StatusIcon status={node.status} size={16} />
                <span className='min-w-0'>
                  <span className='block truncate text-[11px] font-medium' title={node.title}>
                    {node.title}
                  </span>
                  {node.subtitle && (
                    <span className='block truncate text-[11px] tabular-nums text-muted-foreground'>{node.subtitle}</span>
                  )}
                </span>
              </>
            )
            const className = `absolute flex items-center gap-2 rounded-lg border bg-background px-2.5 text-left transition-[box-shadow,border-color,background-color] duration-300 ${STATUS[node.status].node}`
            const style = { left: node.x, top: node.y, width: node.width, height: NODE_HEIGHT }
            return node.stepId ? (
              <button
                key={node.id}
                type='button'
                style={style}
                onClick={() => openStep(node.stepId!)}
                className={`${className} hover:border-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                {content}
              </button>
            ) : (
              <div key={node.id} style={style} className={className}>
                {content}
              </div>
            )
          })}
        </div>
      </div>

      {turn && renderChanges(turn)}
      {turn?.error && <p className='text-destructive-accent'>{turn.error}</p>}

      {turn && turn.steps.length > 0 && (
        <section aria-label='Steps'>
          <h3 className='mb-1 px-2 text-xs text-muted-foreground'>Steps</h3>
          <ol ref={listRef}>
            {turn.steps.map((step) => (
              <StepRow
                key={step.id}
                step={step}
                isOpen={step.id === openStepId}
                onToggle={() => setOpenStepId(step.id === openStepId ? null : step.id)}
              />
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}
