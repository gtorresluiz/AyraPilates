import type { Metadata } from 'next'
import { CLINIC, whatsappUrl } from '@/content/clinic'
import { PageHead } from '../_components/page-head'
import { Band, PrimaryCta, TextLink } from '../_components/section'

export const metadata: Metadata = {
  title: 'Agendar',
  description: 'Agende sua avaliação na Ayra Pilates & Fisioterapia pelo WhatsApp.',
  alternates: { canonical: '/agendar' },
}

/** Until online booking ships (phase 3), booking happens on WhatsApp. */
export default function BookPage() {
  return (
    <>
      <PageHead
        eyebrow="Agendar"
        title="Agende sua avaliação"
        lead="Por enquanto, o agendamento é feito pelo WhatsApp. Em breve, você poderá escolher o horário aqui mesmo."
      />
      <Band aria-label="Como agendar">
        <div className="flex max-w-[52ch] flex-col gap-6">
          <PrimaryCta href={whatsappUrl()}>Abrir conversa no WhatsApp</PrimaryCta>
          <p className="text-ink-muted">
            Se preferir, ligue para{' '}
            <TextLink href={`tel:${CLINIC.phone.e164}`}>{CLINIC.phone.display}</TextLink> ou escreva
            para <TextLink href={`mailto:${CLINIC.email}`}>{CLINIC.email}</TextLink>.
          </p>
        </div>
      </Band>
    </>
  )
}
