'use server'
import { refresh } from 'next/cache'
import {
  adminInvitations,
  fieldErrors,
  inviteMember,
  inviteSchema,
  revokeMember,
  teamDirectory,
} from '@/modules/identity'
import { requireStaff } from '@/shared/auth/staff'
import { publicEnv } from '@/shared/config/env.public'
import { userDb } from '@/shared/db/client'
import { messageFor } from '@/shared/errors'
import type { FormState } from '../../_lib/form-state'
import { guarded, text } from '../../_lib/server'

export async function inviteAction(_prev: FormState, form: FormData): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  const values = {
    email: text(form, 'email'),
    fullName: text(form, 'fullName'),
    role: text(form, 'role'),
    crefito: text(form, 'crefito'),
  }
  return guarded(staff.correlationId, 'admin/equipe/convidar', async () => {
    const parsed = inviteSchema.safeParse(values)
    if (!parsed.success) {
      return {
        status: 'error',
        message: messageFor('VALIDATION'),
        fields: fieldErrors(parsed.error),
        values,
      }
    }
    const r = await inviteMember(
      {
        directory: teamDirectory({
          db: userDb(),
          claims: staff.dbClaims,
          correlationId: staff.correlationId,
        }),
        invitations: adminInvitations(),
      },
      staff,
      {
        ...parsed.data,
        redirectTo: new URL(
          '/admin/auth/confirm?next=/admin/nova-senha',
          publicEnv.NEXT_PUBLIC_SITE_URL,
        ).toString(),
      },
    )
    if (!r.ok) {
      if (r.error.code === 'VALIDATION' && r.error.details?.field === 'crefito') {
        return {
          status: 'error',
          message: messageFor('VALIDATION'),
          fields: { crefito: 'Informe o CREFITO: fisioterapeutas assinam prontuários.' },
          values,
        }
      }
      const message =
        r.error.code === 'CONFLICT'
          ? 'Esta pessoa já tem essa função na equipe.'
          : messageFor(r.error.code)
      return { status: 'error', message, values }
    }
    refresh()
    return {
      status: 'success',
      message: r.value.invited
        ? 'Convite enviado. A pessoa recebe um e-mail para criar a senha.'
        : 'Acesso liberado. Esta pessoa já tinha conta e pode entrar com a senha dela.',
    }
  })
}

export async function revokeAction(membershipId: string, _prev: FormState): Promise<FormState> {
  const staff = await requireStaff({ roles: ['owner'] })
  return guarded(staff.correlationId, 'admin/equipe/revogar', async () => {
    const r = await revokeMember(
      {
        directory: teamDirectory({
          db: userDb(),
          claims: staff.dbClaims,
          correlationId: staff.correlationId,
        }),
      },
      staff,
      membershipId,
    )
    if (!r.ok) {
      const message =
        r.error.code === 'CONFLICT'
          ? 'Não é possível remover a única responsável. Adicione outra responsável antes.'
          : messageFor(r.error.code)
      return { status: 'error', message }
    }
    refresh()
    return { status: 'success', message: 'Acesso encerrado em todos os aparelhos.' }
  })
}
