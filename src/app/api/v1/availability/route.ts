import { availabilityQuerySchema, fieldErrors, publicSlots } from '@/modules/scheduling'
import { allow, gateway } from '../../../_lib/public-booking'
import { json, problem } from '../_lib/http'

/** Free starts of a service over `days` local days from `from` (at most 14). */
export async function GET(req: Request) {
  const q = Object.fromEntries(new URL(req.url).searchParams)
  const parsed = availabilityQuerySchema.safeParse(q)
  if (!parsed.success) return problem({ code: 'VALIDATION' }, { fields: fieldErrors(parsed.error) })
  if (!(await allow('slots'))) return problem({ code: 'RATE_LIMITED' })
  const { gw } = await gateway()
  const r = await publicSlots(gw, new Date(), {
    serviceId: parsed.data.service,
    professionalId: parsed.data.professional ?? null,
    from: parsed.data.from as `${number}-${number}-${number}`,
    days: parsed.data.days,
  })
  if (!r.ok) return problem(r.error)
  return json({
    timeZone: r.value.timeZone,
    slots: r.value.slots.map((s) => ({
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt.toISOString(),
    })),
  })
}
