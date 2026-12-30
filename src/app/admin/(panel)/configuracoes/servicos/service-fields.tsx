import { formatBrl, type ResourceRow, type ServiceRow } from '@/modules/catalog'
import { Field, inputClass } from '../../../_lib/fields'

type Options = {
  resources: ResourceRow[]
  types: { id: string; name: string }[]
}

/** Server-rendered fields of the service form (create and edit). */
export function ServiceFields({ service, resources, types }: Options & { service?: ServiceRow }) {
  const pros = resources.filter((r) => r.kind === 'professional')
  const rooms = resources.filter((r) => r.kind === 'room')
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="version" value={service?.version ?? 0} />
      <div className="sm:col-span-2">
        <Field label="Nome" hint="Como aparece no site e na agenda. Ex.: Pilates em grupo">
          <input name="name" defaultValue={service?.name} className={inputClass} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Descrição" optional>
          <textarea
            name="description"
            defaultValue={service?.description ?? ''}
            rows={3}
            className={`${inputClass} py-2`}
          />
        </Field>
      </div>
      <Field label="Formato">
        <select
          name="modality"
          defaultValue={service?.modality ?? 'individual'}
          className={inputClass}
        >
          <option value="individual">Individual (1 pessoa)</option>
          <option value="group">Turma (várias pessoas)</option>
        </select>
      </Field>
      <Field label="Vagas" hint="Individual: 1.">
        <input
          name="capacity"
          type="number"
          min={1}
          max={50}
          defaultValue={service?.capacity ?? 1}
          className={inputClass}
        />
      </Field>
      <Field label="Duração (min)">
        <input
          name="durationMinutes"
          type="number"
          min={5}
          max={480}
          defaultValue={service?.durationMinutes ?? 50}
          className={inputClass}
        />
      </Field>
      <Field label="Preço" optional hint="Ex.: 120,00">
        <input
          name="price"
          inputMode="decimal"
          defaultValue={service?.priceCents != null ? formatBrl(service.priceCents) : ''}
          className={inputClass}
        />
      </Field>
      <Field label="Intervalo antes (min)" hint="Preparo da sala ou do aparelho.">
        <input
          name="bufferBeforeMinutes"
          type="number"
          min={0}
          max={120}
          defaultValue={service?.bufferBeforeMinutes ?? 0}
          className={inputClass}
        />
      </Field>
      <Field label="Intervalo depois (min)" hint="Higienização, anotações.">
        <input
          name="bufferAfterMinutes"
          type="number"
          min={0}
          max={120}
          defaultValue={service?.bufferAfterMinutes ?? 10}
          className={inputClass}
        />
      </Field>
      <Field label="Profissional">
        <select
          name="professional"
          defaultValue={service?.professional ?? 'any'}
          className={inputClass}
        >
          <option value="any">Qualquer profissional com horário</option>
          {pros.map((p) => (
            <option key={p.id} value={p.id}>
              Só {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Sala">
        <select name="room" defaultValue={service?.room ?? 'none'} className={inputClass}>
          <option value="none">Não precisa de sala</option>
          <option value="any">Qualquer sala livre</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Aparelho" hint="Em turma, cada aluno usa um aparelho do tipo escolhido.">
          <select
            name="equipmentType"
            defaultValue={service?.equipmentType ?? 'none'}
            className={inputClass}
          >
            <option value="none">Não precisa de aparelho</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <fieldset className="flex flex-col gap-3 sm:col-span-2">
        <legend className="mb-1 text-sm font-medium">Agendamento pelo site</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="onlineBooking"
            value="1"
            defaultChecked={service?.onlineBooking ?? false}
            className="size-4 accent-ink"
          />
          Aceitar pedidos pelo site
        </label>
        <Field label="Confirmação">
          <select
            name="confirmation"
            defaultValue={service?.confirmation ?? 'manual'}
            className={inputClass}
          >
            <option value="manual">A clínica confirma cada pedido</option>
            <option value="auto">Confirmado na hora</option>
          </select>
        </Field>
        <Field
          label="Prazo para confirmar (min)"
          hint="Depois disso o pedido expira e a vaga volta. Padrão: 720 (12 h)."
        >
          <input
            name="holdMinutes"
            type="number"
            min={15}
            max={4320}
            defaultValue={service?.holdMinutes ?? 720}
            className={inputClass}
          />
        </Field>
      </fieldset>
      <Field label="Cor na agenda" optional>
        <input
          name="color"
          type="color"
          defaultValue={service?.color ?? '#95623f'}
          className="h-11 w-20 rounded-xs border border-control-border"
        />
      </Field>
      <label className="flex min-h-11 items-center gap-2 self-end text-sm">
        <input
          type="checkbox"
          name="active"
          value="1"
          defaultChecked={service?.active ?? true}
          className="size-4 accent-ink"
        />
        Ativo
      </label>
    </div>
  )
}
