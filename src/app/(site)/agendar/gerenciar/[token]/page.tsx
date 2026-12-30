import type { Metadata } from 'next'
import { io } from 'next/cache'
import Link from 'next/link'
import { CLINIC, fullAddress, whatsappUrl } from '@/content/clinic'
import {
  bookingTokenHash,
  publicManage,
  publicRescheduleSlots,
  STATUS_LABELS,
} from '@/modules/scheduling'
import { addDays, localDateOf, type LocalDate } from '@/shared/time'
import { cn, Notice } from '@/shared/ui'
import { allow, gateway } from '../../../../_lib/public-booking'
import { PageHead } from '../../../_components/page-head'
import { Band, TextLink } from '../../../_components/section'
import { cancelPublicAction, reschedulePublicAction } from '../../actions'
import { PublicForm } from '../../_components/public-form'

// The link is a secret: never indexed, never sent as a referrer.
export const metadata: Metadata = {
  title: 'Seu horário',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

const DAYS = 14

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export default async function ManagePage({
  params,
  searchParams,
}: PageProps<'/agendar/gerenciar/[token]'>) {
  const { token } = await params
  const sp = await searchParams
  await io()
  const hash = bookingTokenHash(token)
  const permitted = hash ? await allow('manage') : false
  const { gw } = await gateway()
  const now = new Date()
  const b = hash && permitted ? await publicManage(gw, now, hash) : null

  if (!b) {
    return (
      <>
        <PageHead
          eyebrow="Agendar"
          title={permitted || !hash ? 'Link inválido ou expirado' : 'Muitas tentativas'}
          lead={
            permitted || !hash
              ? 'Este link não abre mais um horário: ele expira depois do atendimento e deixa de valer quando o horário é cancelado.'
              : 'Aguarde alguns minutos e tente de novo.'
          }
        />
        <Band aria-label="O que fazer">
          <p className="flex flex-wrap gap-x-6">
            <TextLink href="/agendar">Agendar outro horário</TextLink>
            <TextLink href={whatsappUrl()}>Falar pelo WhatsApp</TextLink>
          </p>
        </Band>
      </>
    )
  }

  const tz = b.timeZone
  const when = new Intl.DateTimeFormat('pt-BR', {
    timeZone: tz,
    dateStyle: 'full',
    timeStyle: 'short',
  })
  const time = new Intl.DateTimeFormat('pt-BR', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
  })
  const dayFmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })
  const today = localDateOf(now, tz)
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, i))
  const pickedDay =
    typeof sp.data === 'string' && (days as string[]).includes(sp.data)
      ? (sp.data as LocalDate)
      : null
  const slots =
    b.canReschedule && pickedDay ? await publicRescheduleSlots(gw, now, b, pickedDay, 1) : null
  const pending = b.status === 'pending'

  return (
    <>
      <PageHead
        eyebrow="Seu horário"
        title={b.serviceName}
        lead={<span className="first-letter:uppercase">{when.format(new Date(b.startsAt))}</span>}
      />
      <Band aria-label="Detalhes do horário" className="flex max-w-3xl flex-col gap-10">
        {sp.novo === '1' ? (
          <Notice tone="success">
            <p>
              {pending
                ? 'Pedido enviado. O horário fica reservado até a clínica confirmar.'
                : 'Horário agendado.'}{' '}
              Guarde este link: é por ele que você remarca ou cancela.
            </p>
          </Notice>
        ) : null}
        {sp.remarcado === '1' ? (
          <Notice tone="success">
            <p>Horário remarcado.</p>
          </Notice>
        ) : null}

        <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[max-content_1fr]">
          <dt className="text-ink-muted">Situação</dt>
          <dd>
            {STATUS_LABELS[b.status]}
            {pending && b.holdExpiresAt
              ? `, reservado até ${when.format(new Date(b.holdExpiresAt))}`
              : ''}
          </dd>
          <dt className="text-ink-muted">Profissional</dt>
          <dd>{b.professionalName}</dd>
          <dt className="text-ink-muted">Endereço</dt>
          <dd>{fullAddress()}</dd>
          {b.canCancel ? (
            <>
              <dt className="text-ink-muted">Remarcar ou cancelar até</dt>
              <dd className="first-letter:uppercase">{when.format(new Date(b.cancelDeadline))}</dd>
            </>
          ) : null}
        </dl>

        {b.status === 'pending' || b.status === 'confirmed' ? (
          <p>
            <a
              href={`/agendar/gerenciar/${token}/ics`}
              className="inline-flex min-h-11 items-center rounded-xs border border-ink px-5 font-medium hover:bg-surface-muted"
              download="ayra-horario.ics"
            >
              Adicionar à minha agenda (.ics)
            </a>
          </p>
        ) : null}

        {b.canReschedule ? (
          <section
            aria-labelledby="remarcar"
            className="flex flex-col gap-4 border-t border-rule pt-8"
          >
            <h2 id="remarcar" className="text-xl font-medium">
              Remarcar
            </h2>
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
              {days.map((d) => (
                <li key={d}>
                  <Link
                    href={`/agendar/gerenciar/${token}?data=${d}#remarcar`}
                    aria-current={d === pickedDay ? 'date' : undefined}
                    className={cn(
                      'flex min-h-12 items-center justify-center rounded-xs border px-2 text-sm',
                      d === pickedDay
                        ? 'border-ink bg-ink text-surface'
                        : 'border-control-border bg-surface-raised hover:border-ink',
                    )}
                  >
                    {cap(dayFmt.format(new Date(`${d}T00:00:00Z`)))}
                  </Link>
                </li>
              ))}
            </ul>
            {slots ? (
              slots.ok && slots.value.length ? (
                <PublicForm
                  action={reschedulePublicAction.bind(null, token, tz)}
                  submitLabel="Remarcar para este horário"
                  pendingLabel="Remarcando…"
                >
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-2 text-sm font-medium">Novo horário</legend>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {slots.value.map((s) => (
                        <label
                          key={s.startsAt.toISOString()}
                          className="flex min-h-12 cursor-pointer items-center justify-center rounded-xs border border-control-border bg-surface-raised tabular has-checked:border-ink has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-2 has-focus-visible:outline-focus"
                        >
                          <input
                            type="radio"
                            name="startsAt"
                            value={s.startsAt.toISOString()}
                            required
                            className="sr-only"
                          />
                          {time.format(s.startsAt)}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </PublicForm>
              ) : (
                <p className="text-ink-muted">Nenhum horário livre neste dia.</p>
              )
            ) : (
              <p className="text-sm text-ink-muted">Escolha um dia para ver os horários livres.</p>
            )}
          </section>
        ) : null}

        {b.canCancel ? (
          <section
            aria-labelledby="cancelar"
            className="flex flex-col gap-4 border-t border-rule pt-8"
          >
            <h2 id="cancelar" className="text-xl font-medium">
              Cancelar
            </h2>
            <PublicForm
              action={cancelPublicAction.bind(null, token)}
              submitLabel="Cancelar este horário"
              pendingLabel="Cancelando…"
              variant="secondary"
            >
              <p className="text-ink-muted">Depois de cancelar, este link deixa de funcionar.</p>
            </PublicForm>
          </section>
        ) : b.status === 'pending' || b.status === 'confirmed' ? (
          <p className="border-t border-rule pt-8 text-ink-muted">
            O prazo para remarcar ou cancelar pelo site já passou. Fale com a clínica:{' '}
            <TextLink href={whatsappUrl()}>WhatsApp</TextLink> ou{' '}
            <TextLink href={`tel:${CLINIC.phone.e164}`}>{CLINIC.phone.display}</TextLink>.
          </p>
        ) : null}
      </Band>
    </>
  )
}
