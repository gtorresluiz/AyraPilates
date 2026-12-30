import type { Metadata } from 'next'
import { CLINIC, whatsappUrl } from '@/content/clinic'
import { Medallion } from '../_components/medallion/medallion'
import { PageHead } from '../_components/page-head'
import { Band, Fill, PrimaryCta } from '../_components/section'

export const metadata: Metadata = {
  title: 'Sobre',
  description: `A Ayra Pilates & Fisioterapia e a fisioterapeuta ${CLINIC.professional.name}, em Rudge Ramos, São Bernardo do Campo.`,
  alternates: { canonical: '/sobre' },
}

export default function AboutPage() {
  return (
    <>
      <PageHead
        eyebrow="Sobre"
        title="Um estúdio de saúde, reabilitação e fortalecimento"
        lead="A Ayra atende com hora marcada, numa sala só, com aparelhos de pilates e espaço para a fisioterapia."
      />
      <Band aria-labelledby="mayara">
        <div className="grid gap-12 md:grid-cols-12 md:items-start">
          <div className="flex flex-col gap-5 md:col-span-6">
            <h2 id="mayara" className="font-display text-3xl font-medium">
              {CLINIC.professional.name}
            </h2>
            <p className="text-lg">{CLINIC.professional.role}</p>
            <p className="text-sm text-ink-muted">
              CREFITO <Fill>{CLINIC.professional.crefito}</Fill>
            </p>
            <p className="text-ink-muted">
              <Fill>{'[PREENCHER: formação, instituição e ano (G-S1)]'}</Fill>
            </p>
            <p className="text-ink-muted">
              <Fill>{'[PREENCHER: formação em pilates e especializações (G-S2)]'}</Fill>
            </p>
            <p className="text-ink-muted">
              <Fill>{'[PREENCHER: experiência e áreas de interesse (G-S3)]'}</Fill>
            </p>
          </div>
          <div className="md:col-span-5 md:col-start-8">
            <div className="arch bg-surface-muted p-[8%] pt-[14%]">
              <Medallion />
            </div>
          </div>
        </div>
      </Band>
      <Band tone="sand" aria-labelledby="historia">
        <div className="grid gap-8 md:grid-cols-12">
          <h2 id="historia" className="font-display text-3xl font-medium md:col-span-5">
            A Ayra
          </h2>
          <div className="flex flex-col gap-5 text-ink-muted md:col-span-6 md:col-start-7">
            <p>
              <Fill>
                {
                  '[PREENCHER: quando a clínica abriu, por quê, e o significado do nome “Ayra” (G-S4)]'
                }
              </Fill>
            </p>
            <div className="pt-2">
              <PrimaryCta href={whatsappUrl()}>Agendar avaliação</PrimaryCta>
            </div>
          </div>
        </div>
      </Band>
    </>
  )
}
