import type { Metadata } from 'next'
import { CLINIC } from '@/content/clinic'
import { PageHead } from '../_components/page-head'
import { Band, TextLink } from '../_components/section'

export const metadata: Metadata = {
  title: 'Materiais',
  description: 'Artigos, exercícios e orientações da Ayra Pilates & Fisioterapia.',
  alternates: { canonical: '/materiais' },
  robots: { index: false, follow: true },
}

/** Starts empty with a designed empty state (G-W3); the CMS arrives in phase 4. */
export default function MaterialsPage() {
  return (
    <>
      <PageHead eyebrow="Materiais" title="Artigos, exercícios e orientações" />
      <Band aria-label="Lista de materiais">
        <div className="flex max-w-[52ch] flex-col gap-4">
          <h2 className="text-xl font-medium">Ainda não há materiais publicados.</h2>
          <p className="text-ink-muted">
            Os primeiros textos e exercícios aparecem aqui em breve. Enquanto isso, o Instagram da
            clínica tem novidades.
          </p>
          <TextLink href={CLINIC.instagram.url} external>
            Instagram {CLINIC.instagram.handle}
          </TextLink>
        </div>
      </Band>
    </>
  )
}
