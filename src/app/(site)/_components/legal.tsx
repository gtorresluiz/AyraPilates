import type { ReactNode } from 'react'

/** Long-form legal text: one readable column, hairlines between sections. */
export function LegalBody({ children }: { children: ReactNode }) {
  return (
    <div className="gutter mx-auto max-w-[1440px] pb-24">
      <div className="max-w-[68ch] border-t border-ink pt-10 [&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-medium [&_li]:mt-1 [&_p]:mt-3 [&_p]:text-ink-muted [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-ink-muted">
        {children}
      </div>
    </div>
  )
}
