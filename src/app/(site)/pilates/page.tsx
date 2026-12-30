import type { Metadata } from 'next'
import { CLINIC, whatsappUrl } from '@/content/clinic'
import { PageHead } from '../_components/page-head'
import { ArchPhoto } from '../_components/photo'
import { Band, Fill, PrimaryCta } from '../_components/section'

export const metadata: Metadata = {
  title: 'Pilates de aparelho',
  description:
    'Pilates de aparelho em Rudge Ramos, São Bernardo do Campo: Cadillac, Reformer, Chair e Ladder Barrel, com avaliação antes de começar.',
  alternates: { canonical: '/pilates' },
}

export default function PilatesPage() {
  return (
    <>
      <PageHead
        eyebrow="Pilates"
        title="Pilates nos aparelhos, com molas que ajudam e resistem"
        lead="No pilates de aparelho, molas mudam o quanto cada movimento pesa. A mesma máquina serve para quem está voltando de uma lesão e para quem quer ganhar força."
      />
      <Band aria-labelledby="aparelhos">
        <div className="grid gap-12 md:grid-cols-12">
          <div className="md:col-span-5">
            <ArchPhoto
              slug="estudio-reformer-janela"
              sizes="(min-width: 768px) 38vw, 90vw"
              className="max-w-[460px]"
            />
          </div>
          <div className="flex flex-col gap-8 md:col-span-6 md:col-start-7">
            <h2 id="aparelhos" className="font-display text-3xl font-medium">
              Os aparelhos do estúdio
            </h2>
            <dl className="flex flex-col">
              {CLINIC.equipment.map((e) => (
                <div
                  key={e.name}
                  className="grid gap-1 border-t border-ink py-5 sm:grid-cols-[10rem_1fr] sm:gap-6"
                >
                  <dt className="font-medium">{e.name}</dt>
                  <dd className="text-ink-muted">{e.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Band>
      <Band tone="sand" aria-labelledby="como">
        <div className="grid gap-8 md:grid-cols-12">
          <h2 id="como" className="font-display text-3xl font-medium md:col-span-5">
            Como funciona
          </h2>
          <div className="flex flex-col gap-5 text-ink-muted md:col-span-6 md:col-start-7">
            <p>
              Tudo começa por uma avaliação. Ela mostra como você se move, o que dói ou limita e o
              que você quer alcançar. A partir dela, os exercícios e a frequência são combinados com
              você.
            </p>
            <p>
              <Fill>
                {
                  '[PREENCHER: formato das aulas (individual, dupla ou turma e quantas pessoas por horário) (G-P4, G-P5)]'
                }
              </Fill>
            </p>
            <p>
              Não é preciso experiência anterior nem condicionamento. O pilates não substitui o
              tratamento médico; quando houver dor ou lesão, a fisioterapia pode vir antes ou junto.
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
