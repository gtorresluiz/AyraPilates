import type { Metadata } from 'next'
import { CLINIC, whatsappUrl } from '@/content/clinic'
import { PageHead } from '../_components/page-head'
import { ArchPhoto } from '../_components/photo'
import { Band, Fill, PrimaryCta } from '../_components/section'

export const metadata: Metadata = {
  title: 'Fisioterapia',
  description:
    'Fisioterapia em Rudge Ramos, São Bernardo do Campo: avaliação, tratamento e acompanhamento com fisioterapeuta, com hora marcada.',
  alternates: { canonical: '/fisioterapia' },
}

const SESSION = [
  {
    title: 'Avaliação',
    text: 'Histórico, exames que você trouxer e testes de movimento. Ao final, você entende o que foi encontrado.',
  },
  {
    title: 'Tratamento',
    text: 'Exercícios e técnicas escolhidos para o seu caso, com orientações para fazer em casa quando fizer sentido.',
  },
  {
    title: 'Reavaliação',
    text: 'De tempos em tempos, o que mudou é medido de novo e o plano é ajustado.',
  },
] as const

export default function PhysioPage() {
  return (
    <>
      <PageHead
        eyebrow="Fisioterapia"
        title="Fisioterapia com avaliação, plano e acompanhamento"
        lead={`Atendimento com a fisioterapeuta ${CLINIC.professional.name}, no mesmo estúdio dos aparelhos de pilates, que também podem entrar no tratamento.`}
      />
      <Band aria-labelledby="sessao">
        <div className="grid gap-12 md:grid-cols-12">
          <div className="flex flex-col gap-8 md:col-span-6">
            <h2 id="sessao" className="font-display text-3xl font-medium">
              Como é o acompanhamento
            </h2>
            <ol className="flex flex-col">
              {SESSION.map((s, i) => (
                <li
                  key={s.title}
                  className="grid grid-cols-[2.5rem_1fr] gap-4 border-t border-ink py-5"
                >
                  <span className="tabular text-sm text-ink-muted" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <div className="flex flex-col gap-1">
                    <h3 className="font-medium">{s.title}</h3>
                    <p className="text-ink-muted">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="md:col-span-5 md:col-start-8">
            <ArchPhoto
              slug="estudio-cadillac-reformer"
              sizes="(min-width: 768px) 38vw, 90vw"
              className="max-w-[460px]"
            />
          </div>
        </div>
      </Band>
      <Band tone="sand" aria-labelledby="atende">
        <div className="grid gap-8 md:grid-cols-12">
          <h2 id="atende" className="font-display text-3xl font-medium md:col-span-5">
            O que é atendido
          </h2>
          <div className="flex flex-col gap-5 text-ink-muted md:col-span-6 md:col-start-7">
            <p>
              <Fill>
                {
                  '[PREENCHER: áreas e casos atendidos, nas palavras da Mayara, sem promessa de resultado (G-S3, G-W2)]'
                }
              </Fill>
            </p>
            <p>
              <Fill>{'[PREENCHER: convênios e recibo para reembolso (G-P9)]'}</Fill>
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
