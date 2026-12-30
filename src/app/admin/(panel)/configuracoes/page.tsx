import type { Metadata } from 'next'
import Link from 'next/link'
import { getSettings } from '@/modules/catalog'
import { requireStaff } from '@/shared/auth/staff'
import { userDb } from '@/shared/db/client'
import { Notice } from '@/shared/ui'
import { ActionForm } from '../../_lib/action-form'
import { Field, inputClass } from '../../_lib/fields'
import { saveSettingsAction } from './actions'

export const metadata: Metadata = {
  title: 'Configurações',
  robots: { index: false, follow: false },
}

export default async function SettingsPage() {
  const staff = await requireStaff({ roles: ['owner'], next: '/admin/configuracoes' })
  const settings = await getSettings({
    db: userDb(),
    claims: staff.dbClaims,
    correlationId: staff.correlationId,
  })
  if (!settings) throw new Error('clinic settings missing')
  return (
    <>
      <h1 className="font-display text-3xl">Configurações</h1>
      <nav aria-label="Configurações da agenda">
        <ul className="grid gap-3 sm:grid-cols-3">
          {[
            [
              '/admin/configuracoes/servicos',
              'Serviços',
              'Duração, preço, vagas e o que cada um reserva.',
            ],
            [
              '/admin/configuracoes/recursos',
              'Recursos',
              'Profissionais, salas, aparelhos e expediente.',
            ],
            ['/admin/agenda/bloqueios', 'Bloqueios', 'Feriados, férias, folgas e manutenção.'],
          ].map(([href, title, hint]) => (
            <li key={href}>
              <Link
                href={href!}
                className="flex h-full flex-col gap-1 rounded-xs border border-rule p-4 hover:border-ink"
              >
                <span className="font-medium">{title}</span>
                <span className="text-sm text-ink-muted">{hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-labelledby="regras" className="flex flex-col gap-4 border-t border-rule pt-6">
        <h2 id="regras" className="text-lg font-medium">
          Regras de agendamento
        </h2>
        {settings.defaultsConfirmed ? null : (
          <Notice tone="warning">
            Estes são valores provisórios. Confira e salve para confirmar as regras da clínica.
          </Notice>
        )}
        <ActionForm action={saveSettingsAction} submitLabel="Salvar regras" className="max-w-2xl">
          <input type="hidden" name="version" value={settings.version} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Antecedência mínima pelo site (min)" hint="120 = duas horas antes.">
              <input
                name="minLeadMinutes"
                type="number"
                min={0}
                max={10080}
                defaultValue={settings.minLeadMinutes}
                className={inputClass}
              />
            </Field>
            <Field label="Até quantos dias à frente pelo site">
              <input
                name="maxLeadDays"
                type="number"
                min={1}
                max={365}
                defaultValue={settings.maxLeadDays}
                className={inputClass}
              />
            </Field>
            <Field label="Cancelar sem custo até (horas antes)">
              <input
                name="cancelDeadlineHours"
                type="number"
                min={0}
                max={168}
                defaultValue={settings.cancelDeadlineHours}
                className={inputClass}
              />
            </Field>
            <Field label="Intervalo entre horários oferecidos (min)">
              <select
                name="slotGranularityMinutes"
                defaultValue={settings.slotGranularityMinutes}
                className={inputClass}
              >
                {[5, 10, 15, 20, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} min
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cancelamento fora do prazo">
              <select
                name="lateCancelEffect"
                defaultValue={settings.lateCancelEffect}
                className={inputClass}
              >
                <option value="consume">Conta como sessão feita</option>
                <option value="refund">Devolve a sessão</option>
              </select>
            </Field>
            <Field label="Falta sem aviso">
              <select
                name="noShowEffect"
                defaultValue={settings.noShowEffect}
                className={inputClass}
              >
                <option value="consume">Conta como sessão feita</option>
                <option value="refund">Devolve a sessão</option>
              </select>
            </Field>
          </div>
          <p className="text-sm text-ink-muted">Fuso horário da clínica: {settings.timeZone}.</p>
        </ActionForm>
      </section>
    </>
  )
}
