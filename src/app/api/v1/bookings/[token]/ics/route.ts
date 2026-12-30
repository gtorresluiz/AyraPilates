import { icsResponse } from '../../../../../_lib/public-booking'

/** The booking as an iCalendar file. */
export async function GET(_req: Request, ctx: RouteContext<'/api/v1/bookings/[token]/ics'>) {
  return icsResponse((await ctx.params).token)
}
