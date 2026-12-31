import type { TraceStep } from '@/lib/assistant/types'
import type { AssistantTurn } from './use-assistant-chat'

export type NodeStatus = 'idle' | 'waiting' | TraceStep['status']

export interface GraphNode {
  id: string
  title: string
  subtitle?: string
  status: NodeStatus
  x: number
  y: number
  width: number
  /** The latest step this node ran. */
  stepId?: string
}

export interface GraphEdge {
  id: string
  path: string
  /** Arrow heads, as end points with a direction. */
  heads: { x: number; y: number; to: 'down' | 'left' | 'right' }[]
  status: 'idle' | 'running' | 'done'
}

export const GRAPH_WIDTH = 344
export const NODE_HEIGHT = 48
const LEFT_WIDTH = 120
const RIGHT_X = 156
const RIGHT_WIDTH = GRAPH_WIDTH - RIGHT_X
const LEFT_STEP = 84
const TOOL_STEP = 60

export function formatDuration(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** One node for all steps with the same name. */
function summarize(steps: TraceStep[]): Pick<GraphNode, 'status' | 'subtitle' | 'stepId'> {
  const last = steps.at(-1)
  if (!last) return { status: 'idle' }
  const status = steps.some((s) => s.status === 'running') ? 'running' : last.status
  const ms = steps.reduce((sum, s) => sum + (s.ms ?? 0), 0)
  // Calls to one tool can overlap, so their sum would be longer than the wait.
  const hasTotal = ms > 0 && (last.kind === 'model' || steps.length === 1)
  const parts = [steps.length > 1 && `${steps.length} calls`, hasTotal && formatDuration(ms)]
  return { status, subtitle: parts.filter(Boolean).join(', ') || undefined, stepId: last.id }
}

function confirmationStatus(changes: AssistantTurn['changes']): NodeStatus {
  if (changes.some((c) => c.status === 'saving')) return 'running'
  if (changes.some((c) => c.status === 'waiting')) return 'waiting'
  if (changes.some((c) => c.status === 'failed')) return 'failed'
  return changes.some((c) => c.status === 'saved') ? 'done' : 'stopped'
}

/**
 * Lays out one turn: the question, the model and the answer in a column on the left, and every
 * tool the model used on the right. Without a turn it shows the graph at rest.
 */
export function layoutGraph(turn: AssistantTurn | undefined, isRunning: boolean) {
  const steps = turn?.steps ?? []
  const toolSteps = new Map<string, TraceStep[]>()
  for (const step of steps) {
    if (step.kind === 'tool') toolSteps.set(step.name, [...(toolSteps.get(step.name) ?? []), step])
  }

  let answerStatus: NodeStatus = 'idle'
  if (turn && !isRunning) answerStatus = turn.error ? 'failed' : turn.answer ? 'done' : 'stopped'

  const left: Omit<GraphNode, 'x' | 'y' | 'width'>[] = [
    { id: 'question', title: 'Question', status: turn ? 'done' : 'idle' },
    { id: 'model', title: 'Gemini', ...summarize(steps.filter((s) => s.kind === 'model')) },
  ]
  if (turn && turn.changes.length > 0) {
    left.push({ id: 'confirmation', title: 'Confirmation', status: confirmationStatus(turn.changes) })
  }
  left.push({ id: 'answer', title: 'Answer', status: answerStatus })

  const nodes: GraphNode[] = left.map((node, i) => ({ ...node, x: 0, y: i * LEFT_STEP, width: LEFT_WIDTH }))
  const modelY = LEFT_STEP + NODE_HEIGHT / 2

  const tools: Omit<GraphNode, 'x' | 'y' | 'width'>[] =
    toolSteps.size > 0
      ? [...toolSteps].map(([name, runs]) => ({ id: name, title: name, ...summarize(runs) }))
      : [{ id: 'tools', title: 'Tools', status: 'idle' }]
  const toolsHeight = tools.length * TOOL_STEP - (TOOL_STEP - NODE_HEIGHT)
  const toolsTop = Math.max(0, modelY - toolsHeight / 2)
  const toolNodes = tools.map((node, i) => ({ ...node, x: RIGHT_X, y: toolsTop + i * TOOL_STEP, width: RIGHT_WIDTH }))

  const edges: GraphEdge[] = nodes.slice(1).map((node, i) => {
    const isReached = node.status !== 'idle'
    return {
      id: `to-${node.id}`,
      path: `M ${LEFT_WIDTH / 2} ${nodes[i].y + NODE_HEIGHT} V ${node.y}`,
      heads: [{ x: LEFT_WIDTH / 2, y: node.y, to: 'down' }],
      status: isReached ? 'done' : 'idle',
    }
  })
  for (const node of toolNodes) {
    const y = node.y + NODE_HEIGHT / 2
    const middle = (LEFT_WIDTH + RIGHT_X) / 2
    edges.push({
      id: `tool-${node.id}`,
      path: `M ${LEFT_WIDTH} ${modelY} C ${middle} ${modelY}, ${middle} ${y}, ${RIGHT_X} ${y}`,
      heads: [
        { x: RIGHT_X, y, to: 'right' },
        { x: LEFT_WIDTH, y: modelY, to: 'left' },
      ],
      status: node.status === 'idle' ? 'idle' : node.status === 'running' ? 'running' : 'done',
    })
  }

  const all = [...nodes, ...toolNodes]
  return { nodes: all, edges, height: Math.max(...all.map((n) => n.y)) + NODE_HEIGHT }
}
