import type { ResourceRow } from '@/modules/catalog'
import { Field, inputClass } from '../../../_lib/fields'

export function ResourceFields({
  resource,
  team,
  types,
}: {
  resource?: ResourceRow
  team: { userId: string; fullName: string | null }[]
  types: { id: string; name: string }[]
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="version" value={resource?.version ?? 0} />
      <Field label="Tipo">
        <select name="kind" defaultValue={resource?.kind ?? 'professional'} className={inputClass}>
          <option value="professional">Profissional</option>
          <option value="room">Sala</option>
          <option value="equipment">Aparelho</option>
        </select>
      </Field>
      <Field label="Nome" hint="Ex.: Mayara, Sala 1, Reformer 1">
        <input name="name" defaultValue={resource?.name} className={inputClass} />
      </Field>
      <Field
        label="Acesso ao sistema"
        optional
        hint="Só para profissional: liga a agenda à conta da pessoa."
      >
        <select name="userId" defaultValue={resource?.userId ?? ''} className={inputClass}>
          <option value="">Sem acesso</option>
          {team.map((t) => (
            <option key={t.userId} value={t.userId}>
              {t.fullName ?? 'Sem nome'}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tipo de aparelho" optional hint="Só para aparelho.">
        <select
          name="equipmentTypeId"
          defaultValue={resource?.equipmentTypeId ?? ''}
          className={inputClass}
        >
          <option value="">—</option>
          {types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Pessoas ao mesmo tempo"
        hint="Só para sala. Acima de 1, a sala é compartilhada."
      >
        <input
          name="capacity"
          type="number"
          min={1}
          max={100}
          defaultValue={resource?.capacity ?? 1}
          className={inputClass}
        />
      </Field>
    </div>
  )
}
