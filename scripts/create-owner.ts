/**
 * Creates the clinic and its first owner from environment variables.
 * There are no default credentials anywhere: the password comes from
 * OWNER_INITIAL_PASSWORD, must be changed at first sign-in, and the owner must
 * set up two-step verification before reaching any data.
 *
 *   pnpm owner:create            (reads .env.local)
 *
 * Refuses to run if the clinic already has an active owner.
 */
import { createClient } from '@supabase/supabase-js'
import postgres from 'postgres'
import { z } from 'zod'

const env = z
  .object({
    APP_ENV: z.enum(['local', 'test', 'preview', 'production']),
    NEXT_PUBLIC_SUPABASE_URL: z.url(),
    SUPABASE_SECRET_KEY: z.string().min(20),
    DATABASE_SERVICE_URL: z.url(),
    DEFAULT_CLINIC_SLUG: z.string().regex(/^[a-z0-9-]{2,60}$/),
    CLINIC_NAME: z.string().trim().min(1).max(200),
    OWNER_EMAIL: z.email(),
    OWNER_FULL_NAME: z.string().trim().min(2).max(200),
    OWNER_INITIAL_PASSWORD: z.string().min(12, 'OWNER_INITIAL_PASSWORD precisa de 12+ caracteres'),
  })
  .safeParse(process.env)

if (!env.success) {
  console.error('Variáveis ausentes ou inválidas (valores não são exibidos):')
  for (const i of env.error.issues) console.error(`  ${i.path.join('.')}: ${i.message}`)
  process.exit(1)
}
const e = env.data

const sql = postgres(e.DATABASE_SERVICE_URL, { max: 1, prepare: false, onnotice: () => {} })
const auth = createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
}).auth.admin

async function main(): Promise<void> {
  const [existing] = await sql<{ n: number }[]>`
    select count(*)::int as n
      from public.memberships m join public.clinics c on c.id = m.clinic_id
     where c.slug = ${e.DEFAULT_CLINIC_SLUG} and m.role = 'owner' and m.revoked_at is null`
  if ((existing?.n ?? 0) > 0) {
    console.error(`A clínica "${e.DEFAULT_CLINIC_SLUG}" já tem responsável. Nada foi alterado.`)
    process.exitCode = 1
    return
  }

  const created = await auth.createUser({
    email: e.OWNER_EMAIL,
    password: e.OWNER_INITIAL_PASSWORD,
    email_confirm: true,
    app_metadata: { must_change_password: true },
  })
  if (created.error || !created.data.user) {
    console.error(
      `Não foi possível criar o usuário no Auth (${created.error?.code ?? 'sem código'}).`,
    )
    process.exitCode = 1
    return
  }
  const userId = created.data.user.id

  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('app.actor', 'system', true)`
      const [clinic] = await tx<{ id: string }[]>`
        insert into public.clinics (slug, name) values (${e.DEFAULT_CLINIC_SLUG}, ${e.CLINIC_NAME})
        on conflict (slug) do update set slug = excluded.slug
        returning id`
      await tx`insert into public.clinic_settings (clinic_id) values (${clinic!.id}) on conflict do nothing`
      await tx`insert into public.memberships (clinic_id, user_id, role) values (${clinic!.id}, ${userId}, 'owner')`
      await tx`
        insert into public.staff_profiles (clinic_id, user_id, full_name)
        values (${clinic!.id}, ${userId}, ${e.OWNER_FULL_NAME})`
    })
  } catch (err) {
    // Keep Auth and the database consistent: no orphan account.
    await auth.deleteUser(userId)
    throw err
  }

  console.log('Responsável criada.')
  console.log(
    'Próximos passos: entrar em /admin/entrar, trocar a senha e configurar a verificação em duas etapas.',
  )
  console.log('Apague OWNER_INITIAL_PASSWORD do arquivo de ambiente agora.')
}

main()
  .catch((err: unknown) => {
    console.error('Falhou:', err instanceof Error ? err.name : 'erro desconhecido')
    process.exitCode = 1
  })
  .finally(() => sql.end())
