import type { ReactNode } from 'react'
import { Eyebrow } from './section'

/** Inner-page opening: title left, lead right, a rule underneath. */
export function PageHead({
  eyebrow,
  title,
  lead,
}: {
  eyebrow?: string
  title: string
  lead?: ReactNode
}) {
  return (
    <header className="gutter mx-auto grid max-w-[1440px] gap-6 pt-12 pb-12 md:grid-cols-12 md:pt-20 md:pb-16">
      <div className="flex min-w-0 flex-col gap-4 md:col-span-6">
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <h1 className="font-display text-4xl font-medium text-balance">{title}</h1>
      </div>
      {lead ? (
        <div className="max-w-[52ch] text-lg text-ink-muted md:col-span-5 md:col-start-8 md:self-end">
          {lead}
        </div>
      ) : null}
    </header>
  )
}
