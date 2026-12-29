/** Centered single-column shell for sign-in, MFA and recovery screens. */
export default function AuthLayout({ children }: LayoutProps<'/admin'>) {
  return (
    <div className="min-h-dvh bg-surface text-ink">
      <header className="mx-auto flex max-w-md items-baseline justify-between px-6 pt-10">
        <p className="font-display text-2xl tracking-wide">Ayra</p>
        <p className="text-xs tracking-[0.18em] text-ink-muted uppercase">Área da equipe</p>
      </header>
      <main id="conteudo" className="mx-auto flex max-w-md flex-col gap-8 px-6 pt-12 pb-20">
        {children}
      </main>
    </div>
  )
}
