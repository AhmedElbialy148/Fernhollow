'use client'

import React from 'react'
import {
  CalendarClock,
  CalendarDays,
  Coins,
  Home,
  HousePlus,
  LayoutDashboard,
  PenLine,
  TrendingUp,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { usePermissions } from '@/hooks/usePermissions'
import { ModuleKey } from '@/lib/constants'
import { useAppSelector } from '@/lib/store/hooks'
import { isInternal } from '@/lib/utils'

interface StarterGroup {
  title: string
  /** The group is shown only to people who can open this module. */
  module: ModuleKey
  questions: { icon: LucideIcon; text: string; staffOnly?: boolean }[]
}

/** Shown only to people who may create records in the module. The assistant asks for the details. */
const CHANGE_STARTERS: { icon: LucideIcon; module: ModuleKey; text: string }[] = [
  { icon: HousePlus, module: ModuleKey.PROJECT_BOARD, text: 'Add a new property' },
  { icon: PenLine, module: ModuleKey.PROJECT_BOARD, text: "Change a property's status" },
  { icon: Coins, module: ModuleKey.INVESTORS, text: 'Record a payment to an investor' },
  { icon: TrendingUp, module: ModuleKey.INVESTORS, text: 'Add an investment' },
]

/** Every question here must be one the tools in lib/assistant/tools.ts can answer. */
const STARTER_GROUPS: StarterGroup[] = [
  {
    title: 'Portfolio',
    module: ModuleKey.DASHBOARD,
    questions: [
      { icon: LayoutDashboard, text: 'Give me an overview of my portfolio' },
      { icon: CalendarClock, text: 'Which notes expire in the next 90 days?' },
    ],
  },
  {
    title: 'Properties',
    module: ModuleKey.PROJECT_BOARD,
    questions: [
      { icon: TrendingUp, text: 'Which properties have the most equity?' },
      { icon: Home, text: 'Which properties are for sale right now?' },
    ],
  },
  {
    title: 'Distributions',
    module: ModuleKey.MONTHLY_DISTRIBUTIONS,
    questions: [
      { icon: CalendarDays, text: 'What distributions are due this month?' },
      { icon: Coins, text: 'Show the latest payments to investors' },
    ],
  },
  {
    title: 'Investments',
    module: ModuleKey.INVESTORS,
    questions: [
      { icon: Coins, text: 'List the active investments with their rates and maturity dates' },
      { icon: Users, text: 'Who has invested the most?', staffOnly: true },
    ],
  },
]

/** Ready-made questions for an empty chat. Picking one sends it. */
export default function StarterQuestions({ onPick }: { onPick: (question: string) => void }) {
  const { canView, canCreate } = usePermissions()
  const isStaff = isInternal(useAppSelector((state) => state.user.user))
  const changeStarters = CHANGE_STARTERS.filter((starter) => canCreate(starter.module))
  const groups: Pick<StarterGroup, 'title' | 'questions'>[] = STARTER_GROUPS.filter((group) => canView(group.module))
  if (changeStarters.length > 0) groups.push({ title: 'Make a change', questions: changeStarters })

  return (
    <div className='space-y-6'>
      <div className='space-y-2 pt-4 text-center'>
        <h2 className='text-lg font-medium'>Ask a question to get started</h2>
        <p className='text-muted-foreground'>
          The assistant only sees what you can see.
          {changeStarters.length > 0 && ' Nothing changes until you confirm it.'}
        </p>
      </div>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title} className='space-y-2'>
          <h3 className='text-center text-muted-foreground'>{group.title}</h3>
          <div className='grid grid-cols-2 gap-2'>
            {group.questions.filter((question) => isStaff || !question.staffOnly).map(({ icon: Icon, text }) => (
              <button
                key={text}
                type='button'
                onClick={() => onPick(text)}
                className='flex flex-col items-start gap-3 rounded-lg border border-border bg-foreground/5 p-3 text-left font-medium transition-colors hover:border-tertiary/50 hover:bg-tertiary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              >
                <Icon size={18} className='text-muted-foreground' aria-hidden />
                {text}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
