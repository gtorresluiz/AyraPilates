import type { Metadata } from 'next'
import { io } from 'next/cache'
import Link from 'next/link'
import { CLINIC, whatsappUrl } from '@/content/clinic'
import { publicServices, publicSlots, type PublicService } from '@/modules/scheduling'
import { publicEnv } from '@/shared/config/env.public'
import { addDays, DEFAULT_TIME_ZONE, localDateOf, type LocalDate } from '@/shared/time'
import { cn } from '@/shared/ui'
import { allow, gateway } from '../../_lib/public-booking'
import { PageHead } from '../_components/page-head'
import { Band, PrimaryCta, TextLink } from '../_components/section'
import { bookPublicAction } from './actions'
import { FieldError, PublicField, PublicForm } from './_components/public-form'
import { Turnstile } from './_components/turnstile'

export const metadata: Metadata = {
  title: 'Agendar',
  description: 'Escolha um horário para sua avaliação na Ayra Pilates & Fisioterapia.',
  alternates: { canonical: '/agendar' },
}

const DAYS = 14
const pick = (v: unknown) => (typeof v === 'string' ? v : '')

const choice =
  'flex min-h-12 items-center justify-center rounded-xs border px-4 text-base transition-colors'
const chosen = 'border-ink bg-ink text-surface'
const open = 'border-control-border bg-surface-raised hover:border-ink'

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`passo-${n}`} className="flex flex-col gap-4">
      <h2 id={`passo-${n}`} className="flex items-baseline gap-3 text-xl font-medium">
        <span className="text-sm text-ink-muted tabular">{n}.</span> {title}
      </h2>
      {children}
    </section>
  )
}

function Fallback() {
  return (
    <div className="flex max-w-[52ch] flex-col gap-6">
      <PrimaryCta href={whatsappUrl()}>Abrir conversa no WhatsApp</PrimaryCta>
      <p className="text-ink-muted">
        Se preferir, ligue para{' '}
        <TextLink href={`tel:${CLINIC.phone.e164}`}>{CLINIC.phone.display}</TextLink> ou escreva
        para <TextLink href={`mailto:${CLINIC.email}`}>{CLINIC.email}</TextLink>.
      </p>
    </div>
  )
}

const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short' })
const MONTH = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'short' })
const bare = (s: string) => s.replace('.', '')

/** Day chip face: weekday, a large number and the month, readable at a glance. */
function DayFace({ d, muted = false }: { d: string; muted?: boolean }) {
  const date = new Date(`${d}T00:00:00Z`)
  return (
    <>
      <span className="text-xs">{bare(WEEKDAY.format(date))}</span>
      <span className={cn('text-xl leading-tight font-medium tabular', muted && 'line-through')}>
        {Number(d.slice(8))}
      </span>
      <span className="text-xs">{bare(MONTH.format(date))}</span>
    </>
  )
}

export default async function BookPage({ searchParams }: PageProps<'/agendar'>) {
  const sp = await searchParams
  // Slots depend on the current time: rendered per request.
  await io()
  const { gw } = await gateway()
  const services = await publicServices(gw)

  if (services.length === 0) {
    return (
      <>
        <PageHead
          eyebrow="Agendar"
          title="Agende sua avaliação"
          lead="O agendamento é feito pelo WhatsApp, por telefone ou por e-mail."
        />
        <Band aria-label="Como agendar">
          <Fallback />
        </Band>
      </>
    )
  }

  const service: PublicService | undefined =
    services.length === 1 ? services[0] : services.find((s) => s.id === pick(sp.servico))
  const pros = service?.professionals ?? []
  const proId =
    pros.length === 1
      ? pros[0]!.id
      : pros.some((p) => p.id === pick(sp.profissional))
        ? pick(sp.profissional)
        : ''
  const today = localDateOf(new Date(), DEFAULT_TIME_ZONE)

  let timeZone = DEFAULT_TIME_ZONE
  let byDay = new Map<string, Date[]>()
  let limited = false
  if (service) {
    if (await allow('slots')) {
      const r = await publicSlots(gw, new Date(), {
        serviceId: service.id,
        professionalId: proId || null,
        from: today,
        days: DAYS,
      })
      if (r.ok) {
        timeZone = r.value.timeZone
        byDay = new Map()
        for (const s of r.value.slots) {
          const d = localDateOf(s.startsAt, timeZone)
          byDay.set(d, [...(byDay.get(d) ?? []), s.startsAt])
        }
      }
    } else {
      limited = true
    }
  }
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i))
  const dayParam = pick(sp.data)
  const day = (days as string[]).includes(dayParam) ? (dayParam as LocalDate) : undefined
  const startIso = pick(sp.horario)
  const start = day && byDay.get(day)?.find((d) => d.toISOString() === startIso)

  const href = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams()
    const merged = {
      servico: service?.id,
      profissional: proId || undefined,
      data: day,
      horario: undefined as string | undefined,
      ...p,
    }
    for (const [k, v] of Object.entries(merged)) if (v) q.set(k, v)
    return `/agendar?${q}#${p.horario ? 'dados' : p.data ? 'horarios' : 'dias'}`
  }
  const f = {
    long: new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
    time: new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' }),
  }
  const utcDate = (d: string) => new Date(`${d}T00:00:00Z`)
  let n = 0

  return (
    <>
      <PageHead
        eyebrow="Agendar"
        title="Agende sua avaliação"
        lead="Escolha o dia e o horário. Não pedimos nenhuma informação de saúde aqui: isso fica para a avaliação."
      />
      <Band aria-label="Agendamento" className="flex max-w-3xl flex-col gap-12">
        {services.length > 1 ? (
          <Step n={++n} title="Serviço">
            <ul className="grid gap-2 sm:grid-cols-2">
              {services.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/agendar?servico=${s.id}#dias`}
                    aria-current={s.id === service?.id ? 'true' : undefined}
                    className={cn(
                      choice,
                      'h-full flex-col items-start py-3 text-left',
                      s.id === service?.id ? chosen : open,
                    )}
                  >
                    <span className="font-medium">{s.name}</span>
                    <span className="text-sm opacity-80">{s.durationMinutes} min</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Step>
        ) : (
          <p className="text-lg">
            {service!.name} <span className="text-ink-muted">· {service!.durationMinutes} min</span>
          </p>
        )}

        {service && pros.length > 1 ? (
          <Step n={++n} title="Profissional">
            <ul className="flex flex-wrap gap-2">
              {[{ id: '', name: 'Qualquer' }, ...pros].map((p) => (
                <li key={p.id || 'any'}>
                  <Link
                    href={href({ profissional: p.id || undefined, data: undefined })}
                    aria-current={p.id === proId ? 'true' : undefined}
                    className={cn(choice, p.id === proId ? chosen : open)}
                  >
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Step>
        ) : null}

        {service ? (
          <Step n={++n} title="Dia">
            {limited ? (
              <p className="text-erro">Muitas consultas em pouco tempo. Aguarde alguns minutos.</p>
            ) : byDay.size === 0 ? (
              <div className="flex flex-col gap-4">
                <p>Nenhum horário livre nas próximas duas semanas.</p>
                <Fallback />
              </div>
            ) : (
              <ul id="dias" className="grid grid-cols-5 gap-2 sm:grid-cols-7">
                {days.map((d) => {
                  const count = byDay.get(d)?.length ?? 0
                  return (
                    <li key={d}>
                      {count ? (
                        <Link
                          href={href({ data: d })}
                          aria-current={d === day ? 'date' : undefined}
                          className={cn(
                            choice,
                            'h-full flex-col gap-0 px-1 py-2',
                            d === day ? chosen : open,
                          )}
                        >
                          <DayFace d={d} />
                          <span className="sr-only">, {count} horários</span>
                        </Link>
                      ) : (
                        <span
                          className={cn(
                            choice,
                            'h-full flex-col gap-0 px-1 py-2 text-ink-muted',
                            'border-rule',
                          )}
                        >
                          <DayFace d={d} muted />
                          <span className="sr-only">, sem horários</span>
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Step>
        ) : null}

        {service && day && byDay.get(day) ? (
          <Step
            n={++n}
            title={`Horário, ${f.long.format(utcDate(day)).replace('-feira', '\u2011feira')}`}
          >
            <ul id="horarios" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {byDay.get(day)!.map((t) => (
                <li key={t.toISOString()}>
                  <Link
                    href={href({ horario: t.toISOString() })}
                    aria-current={start && t.getTime() === start.getTime() ? 'true' : undefined}
                    className={cn(
                      choice,
                      'tabular',
                      start && t.getTime() === start.getTime() ? chosen : open,
                    )}
                  >
                    {f.time.format(t)}
                  </Link>
                </li>
              ))}
            </ul>
          </Step>
        ) : null}

        {service && start ? (
          <Step n={++n} title="Seus dados">
            <p id="dados" className="text-ink-muted">
              {service.name}, {f.long.format(utcDate(day!))}, às {f.time.format(start)}.
              {service.confirmation === 'manual'
                ? ' O horário fica reservado para você até a clínica confirmar.'
                : ''}
            </p>
            <PublicForm
              action={bookPublicAction}
              submitLabel="Pedir este horário"
              pendingLabel="Enviando…"
              className="max-w-md"
            >
              <input type="hidden" name="serviceId" value={service.id} />
              <input type="hidden" name="professionalId" value={proId} />
              <input type="hidden" name="startsAt" value={start.toISOString()} />
              <input type="hidden" name="idempotencyKey" value={crypto.randomUUID()} />
              <PublicField name="fullName" label="Nome completo" autoComplete="name" required />
              <PublicField
                name="phone"
                label="Celular com DDD"
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="(11) 90000-0000"
                required
              />
              <PublicField name="email" label="E-mail" type="email" autoComplete="email" optional />
              <div className="flex flex-col gap-1">
                <label className="flex min-h-11 items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    name="acceptTerms"
                    required
                    aria-describedby="f-acceptTerms-error"
                    className="mt-0.5 size-5 shrink-0"
                  />
                  <span>
                    Li e aceito os{' '}
                    <Link href="/termos" className="text-accent underline underline-offset-4">
                      termos de uso
                    </Link>{' '}
                    e a{' '}
                    <Link href="/privacidade" className="text-accent underline underline-offset-4">
                      política de privacidade
                    </Link>
                    .
                  </span>
                </label>
                <FieldError name="acceptTerms" />
              </div>
              <Turnstile siteKey={publicEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
            </PublicForm>
          </Step>
        ) : null}

        <p className="text-sm text-ink-muted">
          Prefere conversar? <TextLink href={whatsappUrl()}>Fale pelo WhatsApp</TextLink>
        </p>
      </Band>
    </>
  )
}
