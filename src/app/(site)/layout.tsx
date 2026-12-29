import { Intro } from './_components/intro'
import { RevealObserver } from './_components/reveal-observer'
import { SiteFooter } from './_components/site-footer'
import { SiteHeader } from './_components/site-header'

/** Public site shell. No analytics, no tracking scripts. */
export default function SiteLayout({ children }: LayoutProps<'/'>) {
  return (
    <>
      <SiteHeader />
      <main id="conteudo">{children}</main>
      <SiteFooter />
      <Intro />
      <RevealObserver />
    </>
  )
}
