import { notFound } from 'next/navigation'
import { MedallionStill } from './still'

/**
 * Renders the 3D medallion alone at a fixed size, so scripts/capture-medallion
 * can save the static fallback image. 404 in production.
 */
export default function MedallionDevPage() {
  if (process.env.APP_ENV === 'production') notFound()
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-muted">
      <h1 className="sr-only">Medalhão</h1>
      <MedallionStill />
    </main>
  )
}
