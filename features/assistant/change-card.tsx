'use client'

import React from 'react'
import { Button } from '@/components/ui/button'
import type { TurnChange } from './use-assistant-chat'

const RESULT_TEXT = {
  saving: 'Saving…',
  saved: 'Saved.',
  cancelled: 'Cancelled. Nothing was changed.',
  failed: 'Not saved.',
}

/** A change the assistant prepared, with the buttons that apply or drop it. */
export default function ChangeCard({
  item: { change, status, error },
  onDecide,
}: {
  item: TurnChange
  onDecide: (isConfirmed: boolean) => void
}) {
  return (
    <section
      aria-label={change.title}
      className={`space-y-3 rounded-lg border p-3 ${
        change.isDestructive ? 'border-destructive-accent/50' : 'border-border'
      }`}
    >
      <h3 className='break-words font-medium'>{change.title}</h3>
      {change.details.length > 0 && (
        <dl className='space-y-1.5'>
          {change.details.map(({ label, from, to }) => (
            <div key={label} className='grid grid-cols-[2fr_3fr] gap-3'>
              <dt className='text-muted-foreground'>{label}</dt>
              <dd className='break-words tabular-nums'>
                {from !== undefined && (
                  <>
                    <span className='sr-only'>from </span>
                    <span className='text-muted-foreground line-through'>{from}</span>
                    <span className='sr-only'> to</span>{' '}
                  </>
                )}
                {to}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {status === 'waiting' ? (
        <div className='flex items-center gap-2'>
          <Button size='sm' variant={change.isDestructive ? 'destructive' : 'default'} onClick={() => onDecide(true)}>
            Confirm
          </Button>
          <Button size='sm' variant='outline' onClick={() => onDecide(false)}>
            Cancel
          </Button>
          {change.isDestructive && <span className='text-xs text-muted-foreground'>This cannot be undone.</span>}
        </div>
      ) : (
        <p className={status === 'failed' ? 'text-destructive-accent' : 'text-muted-foreground'}>
          {RESULT_TEXT[status]} {error}
        </p>
      )}
    </section>
  )
}
