import {
  bookingTokenHash,
  fieldErrors,
  publicCancel,
  publicManage,
  publicReschedule,
  rescheduleSchema,
} from '@/modules/scheduling'
import { allow, gateway, publicView } from '../../../../_lib/public-booking'
import { checkMutation, json, problem, readJson } from '../../_lib/http'

type Ctx = RouteContext<'/api/v1/bookings/[token]'>

async function open(ctx: Ctx) {
  const { token } = await ctx.params
  const hash = bookingTokenHash(token)
  if (!hash) return { error: problem({ code: 'NOT_FOUND' }) }
  if (!(await allow('manage'))) return { error: problem({ code: 'RATE_LIMITED' }) }
  const { gw } = await gateway()
  return { hash, gw }
}

/** The booking behind the secret token. */
export async function GET(_req: Request, ctx: Ctx) {
  const o = await open(ctx)
  if ('error' in o) return o.error
  const b = await publicManage(o.gw, new Date(), o.hash)
  return b ? json(publicView(b)) : problem({ code: 'NOT_FOUND' })
}

/** Reschedules to `startsAt` (same professional and room), until the deadline. */
export async function PATCH(req: Request, ctx: Ctx) {
  const refused = checkMutation(req, true)
  if (refused) return refused
  const parsed = rescheduleSchema.safeParse(await readJson(req))
  if (!parsed.success) return problem({ code: 'VALIDATION' }, { fields: fieldErrors(parsed.error) })
  const o = await open(ctx)
  if ('error' in o) return o.error
  const r = await publicReschedule(o.gw, new Date(), o.hash, new Date(parsed.data.startsAt))
  if (!r.ok) return problem(r.error)
  const b = await publicManage(o.gw, new Date(), o.hash)
  return json(b ? publicView(b) : r.value)
}

/** Cancels, until the deadline. The token stops working afterwards. */
export async function DELETE(req: Request, ctx: Ctx) {
  const refused = checkMutation(req, false)
  if (refused) return refused
  const o = await open(ctx)
  if ('error' in o) return o.error
  const r = await publicCancel(o.gw, o.hash)
  return r.ok ? json({ status: 'cancelled' }) : problem(r.error)
}
