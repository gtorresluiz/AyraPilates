import { fieldErrors, publicBookingSchema } from '@/modules/scheduling'
import { bookOnline, manageUrl } from '../../../_lib/public-booking'
import { checkMutation, json, problem, readJson } from '../_lib/http'

/**
 * Books a time. Requires `Idempotency-Key` (8 to 200 characters): a retry with
 * the same key and body returns the first answer (without the link, which is
 * only ever shown once); the same key with another body is a 409.
 */
export async function POST(req: Request) {
  const refused = checkMutation(req, true)
  if (refused) return refused
  const key = req.headers.get('idempotency-key') ?? ''
  if (key.length < 8 || key.length > 200) {
    return problem({ code: 'VALIDATION' }, { reason: 'idempotency_key' })
  }
  const parsed = publicBookingSchema.safeParse(await readJson(req))
  if (!parsed.success) return problem({ code: 'VALIDATION' }, { fields: fieldErrors(parsed.error) })
  const r = await bookOnline(parsed.data, key)
  if (!r.ok) return problem(r.error)
  const { token, ...booking } = r.value
  return json(
    token
      ? { ...booking, manageToken: token, manageUrl: manageUrl(token) }
      : { ...booking, replayed: true },
    token ? 201 : 200,
  )
}
