import { publicServices } from '@/modules/scheduling'
import { gateway } from '../../../_lib/public-booking'
import { json } from '../_lib/http'

/** Services bookable online, with the professionals who take each one. */
export async function GET() {
  const { gw } = await gateway()
  const services = await publicServices(gw)
  return json({ services })
}
