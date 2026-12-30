import type { Metadata } from 'next'
import { whatsappUrl } from '@/content/clinic'
import { PageHead } from '../_components/page-head'
import { Band, Fill, PrimaryCta } from '../_components/section'

export const metadata: Metadata = {
  title: 'Dúvidas frequentes',
  description: 'Perguntas frequentes sobre pilates, fisioterapia e agendamento na Ayra.',
  alternates: { canonical: '/duvidas' },
}

/**
 * Questions proposed from the briefing; answers come from Mayara (G-W1).
 * FAQPage structured data is added only once answers are real.
 */
const FAQ = [
  {
    q: 'Preciso de experiência para começar o pilates?',
    a: '[PREENCHER: resposta da Mayara (G-W1)]',
  },
  { q: 'O que levar e que roupa usar?', a: '[PREENCHER: resposta da Mayara (G-W1)]' },
  { q: 'Como é a primeira consulta?', a: '[PREENCHER: resposta da Mayara (G-W1)]' },
  { q: 'Gestantes podem fazer pilates?', a: '[PREENCHER: resposta da Mayara (G-W1)]' },
  { q: 'Há idade mínima?', a: '[PREENCHER: resposta da Mayara (G-W1)]' },
  {
    q: 'Atendem convênio ou emitem recibo para reembolso?',
    a: '[PREENCHER: resposta da Mayara (G-P9)]',
  },
  { q: 'Quais as formas de pagamento?', a: '[PREENCHER: resposta da Mayara (G-P8)]' },
  {
    q: 'Como remarcar ou cancelar?',
    a: '[PREENCHER: regra de cancelamento confirmada (G-O8, G-O9)]',
  },
] as const

export default function FaqPage() {
  return (
    <>
      <PageHead eyebrow="Dúvidas" title="Perguntas frequentes" />
      <Band aria-label="Perguntas e respostas" rule={false}>
        <div className="grid gap-12 md:grid-cols-12">
          <div className="flex flex-col divide-y divide-ink border-y border-ink md:col-span-8">
            {FAQ.map((item) => (
              <details key={item.q} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-medium [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <span aria-hidden="true" className="relative size-4 shrink-0">
                    <span className="absolute inset-x-0 top-1/2 h-px bg-ink" />
                    <span className="absolute inset-y-0 left-1/2 w-px bg-ink transition-transform duration-200 group-open:scale-y-0" />
                  </span>
                </summary>
                <p className="max-w-[60ch] pb-6 text-ink-muted">
                  <Fill>{item.a}</Fill>
                </p>
              </details>
            ))}
          </div>
          <aside className="flex flex-col gap-4 md:col-span-3 md:col-start-10">
            <p className="text-ink-muted">Não encontrou o que procurava?</p>
            <PrimaryCta href={whatsappUrl('Olá! Tenho uma dúvida sobre a Ayra.')}>
              Perguntar no WhatsApp
            </PrimaryCta>
          </aside>
        </div>
      </Band>
    </>
  )
}
