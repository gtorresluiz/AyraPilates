import type { Metadata } from 'next'
import Link from 'next/link'
import { CLINIC, fullAddress, mapsUrl, whatsappUrl } from '@/content/clinic'
import { ClinicJsonLd } from './_components/json-ld'
import { Medallion } from './_components/medallion/medallion'
import { ArchPhoto } from './_components/photo'
import { Band, Eyebrow, Fill, PrimaryCta, TextLink } from './_components/section'

export const metadata: Metadata = {
  title: { absolute: 'Ayra Pilates & Fisioterapia · Rudge Ramos, São Bernardo do Campo' },
  description:
    'Estúdio de pilates de aparelho e fisioterapia em Rudge Ramos, São Bernardo do Campo. Atendimento com hora marcada. Agende sua avaliação.',
  alternates: { canonical: '/' },
}

const STEPS = [
  {
    n: '01',
    title: 'Avaliação',
    text: 'Antes de qualquer exercício, uma conversa sobre o que você sente, o que já fez e o que quer. Depois, uma avaliação do movimento.',
  },
  {
    n: '02',
    title: 'Plano',
    text: 'Com a avaliação em mãos, combinamos o caminho: pilates, fisioterapia ou os dois, e com que frequência.',
  },
  {
    n: '03',
    title: 'Sessões',
    text: 'Horários marcados com antecedência. A cada etapa, o plano é revisto conforme o seu corpo responde.',
  },
] as const

export default function HomePage() {
  return (
    <>
      <ClinicJsonLd />

      {/* Hero: text anchored left, the studio in an arch on the right. */}
      <section className="gutter mx-auto grid max-w-[1440px] gap-10 pt-10 pb-16 md:grid-cols-12 md:items-end md:gap-8 md:pt-16 md:pb-24">
        <div className="flex flex-col gap-6 md:col-span-6 md:pb-8">
          <Eyebrow>Rudge Ramos · São Bernardo do Campo</Eyebrow>
          <h1 className="font-display text-4xl font-medium text-balance">
            Pilates de aparelho e fisioterapia, com hora marcada.
          </h1>
          <p className="max-w-[46ch] text-lg text-ink-muted">
            Um estúdio de saúde, reabilitação e fortalecimento, com aparelhos de madeira e luz da
            sacada. Você começa por uma avaliação com a fisioterapeuta {CLINIC.professional.name}.
          </p>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 pt-2">
            <PrimaryCta href={whatsappUrl()}>Agendar avaliação</PrimaryCta>
            <TextLink href="/espaco">Conhecer o espaço</TextLink>
          </div>
        </div>
        <div className="md:col-span-5 md:col-start-8">
          <ArchPhoto
            slug="estudio-vista-ampla"
            sizes="(min-width: 768px) 38vw, 90vw"
            priority
            className="mx-auto w-full max-w-[520px]"
          />
        </div>
      </section>

      {/* First time: a timeline drawn with hairlines. */}
      <Band tone="sand" aria-labelledby="primeira-vez">
        <div className="grid gap-12 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 id="primeira-vez" className="font-display text-3xl font-medium">
              Como é a primeira vez
            </h2>
          </div>
          <ol className="grid gap-10 md:col-span-8 md:grid-cols-3 md:gap-6">
            {STEPS.map((s) => (
              <li key={s.n} className="flex flex-col gap-3 border-t border-ink pt-5">
                <span className="tabular text-sm text-ink-muted" aria-hidden="true">
                  {s.n}
                </span>
                <h3 className="text-xl font-medium">{s.title}</h3>
                <p className="text-ink-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </Band>

      {/* Two practices, side by side, split by a vertical rule. */}
      <Band aria-label="Pilates e fisioterapia">
        <div className="grid md:grid-cols-2">
          <article className="flex flex-col gap-4 pb-12 md:border-r md:border-ink md:pr-12 md:pb-0">
            <h2 className="font-display text-3xl font-medium">Pilates</h2>
            <p className="max-w-[48ch] text-ink-muted">
              Exercícios nos aparelhos, com molas que ajudam ou resistem ao movimento. Trabalham
              força, controle e mobilidade, no ritmo de quem está começando ou voltando.
            </p>
            <TextLink href="/pilates">Como funciona o pilates</TextLink>
          </article>
          <article className="flex flex-col gap-4 border-t border-ink pt-12 md:border-t-0 md:pt-0 md:pl-12">
            <h2 className="font-display text-3xl font-medium">Fisioterapia</h2>
            <p className="max-w-[48ch] text-ink-muted">
              Avaliação, tratamento e acompanhamento por fisioterapeuta, com exercícios e técnicas
              escolhidos a partir do que a avaliação mostrar.
            </p>
            <TextLink href="/fisioterapia">Como é a sessão</TextLink>
          </article>
        </div>
      </Band>

      {/* The mirror wall: three arches, as in the studio. */}
      <Band tone="sand" aria-labelledby="espaco">
        <div className="flex flex-col gap-12">
          <div className="grid gap-6 md:grid-cols-12">
            <h2 id="espaco" className="font-display text-3xl font-medium md:col-span-5">
              Uma sala, três espelhos em arco
            </h2>
            <p className="max-w-[52ch] text-ink-muted md:col-span-6 md:col-start-7">
              Cadillac, Reformer, Chair, Ladder Barrel e espaldar, todos em madeira, numa sala clara
              com porta para a sacada. Os arcos deste site vêm dos espelhos da parede.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 md:gap-8">
            <ArchPhoto slug="estudio-aparelhos-espelhos" sizes="30vw" />
            <ArchPhoto
              slug="estudio-luz-da-sacada"
              sizes="30vw"
              className="translate-y-6 md:translate-y-12"
            />
            <ArchPhoto slug="estudio-cadillac-reformer" sizes="30vw" />
          </div>
          <div className="pt-6 md:pt-10">
            <TextLink href="/espaco">Ver o espaço e como chegar</TextLink>
          </div>
        </div>
      </Band>

      {/* Who: the medallion stands in for a portrait (photos await consent). */}
      <Band aria-labelledby="quem">
        <div className="grid gap-12 md:grid-cols-12 md:items-center">
          <div className="md:col-span-5">
            <div className="arch bg-surface-muted p-[8%] pt-[14%]">
              <Medallion />
            </div>
          </div>
          <div className="flex flex-col gap-5 md:col-span-6 md:col-start-7">
            <Eyebrow>Quem atende</Eyebrow>
            <h2 id="quem" className="font-display text-3xl font-medium">
              {CLINIC.professional.name}
            </h2>
            <p className="text-lg">{CLINIC.professional.role}</p>
            <p className="text-sm text-ink-muted">
              CREFITO <Fill>{CLINIC.professional.crefito}</Fill>
            </p>
            <p className="max-w-[52ch] text-ink-muted">
              <Fill>
                {
                  '[PREENCHER: apresentação curta na voz da Mayara: formação, há quanto tempo atende e o que a trouxe ao pilates (G-S1 a G-S3, G-S6)]'
                }
              </Fill>
            </p>
            <TextLink href="/sobre">Sobre a Ayra</TextLink>
          </div>
        </div>
      </Band>

      {/* Address, typographic. */}
      <Band tone="sand" aria-labelledby="onde">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="md:col-span-7">
            <h2 id="onde" className="sr-only">
              Onde fica
            </h2>
            <p className="font-display text-3xl leading-tight font-medium">
              {CLINIC.address.street}
              <br />
              {CLINIC.address.district}, {CLINIC.address.city}
            </p>
          </div>
          <div className="flex flex-col gap-1 md:col-span-4 md:col-start-9 md:pt-2">
            <TextLink href={mapsUrl()} external>
              Abrir no mapa
            </TextLink>
            <TextLink href={whatsappUrl()}>Falar pelo WhatsApp</TextLink>
            <Link
              href="/duvidas"
              className="inline-flex min-h-11 items-center text-accent underline decoration-1 underline-offset-[6px]"
            >
              Dúvidas frequentes
            </Link>
            <span className="sr-only">{fullAddress()}</span>
          </div>
        </div>
      </Band>
    </>
  )
}
