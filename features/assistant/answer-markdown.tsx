'use client'

import React from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

/**
 * Links and images are not rendered. Answers contain text from the database, and a crafted
 * URL in it could send data to another site.
 */
const COMPONENTS: Components = {
  a: ({ children }) => <span>{children}</span>,
  img: () => null,
  p: ({ children }) => <p className='mb-2 last:mb-0'>{children}</p>,
  ul: ({ children }) => <ul className='mb-2 list-disc space-y-1 pl-5 last:mb-0'>{children}</ul>,
  ol: ({ children }) => <ol className='mb-2 list-decimal space-y-1 pl-5 last:mb-0'>{children}</ol>,
  h1: ({ children }) => <p className='mb-1 mt-3 font-semibold first:mt-0'>{children}</p>,
  h2: ({ children }) => <p className='mb-1 mt-3 font-semibold first:mt-0'>{children}</p>,
  h3: ({ children }) => <p className='mb-1 mt-3 font-semibold first:mt-0'>{children}</p>,
  table: ({ children }) => (
    <div className='mb-2 overflow-x-auto rounded-md border border-border last:mb-0'>
      <table className='w-full text-left text-xs tabular-nums'>{children}</table>
    </div>
  ),
  th: ({ children }) => <th className='border-b border-border px-2 py-1.5 font-medium'>{children}</th>,
  td: ({ children }) => <td className='border-b border-border/50 px-2 py-1.5 align-top'>{children}</td>,
}

export default React.memo(function AnswerMarkdown({ text }: { text: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
      {text}
    </Markdown>
  )
})
