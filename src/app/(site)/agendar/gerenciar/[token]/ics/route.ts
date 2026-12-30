import { icsResponse } from '../../../../../_lib/public-booking'

/** "Add to my calendar": one event, UTC times, no personal data in the file. */
export async function GET(_req: Request, ctx: RouteContext<'/agendar/gerenciar/[token]/ics'>) {
  return icsResponse((await ctx.params).token)
}
