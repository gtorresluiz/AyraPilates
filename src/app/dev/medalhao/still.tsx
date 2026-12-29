'use client'
import dynamic from 'next/dynamic'
import { useState } from 'react'

// Dev-only: deep import of the site scene to render it in isolation.
const Scene = dynamic(() => import('../../(site)/_components/medallion/scene'), { ssr: false })

export function MedallionStill() {
  const [ready, setReady] = useState(false)
  return (
    <div data-ready={ready || undefined} data-testid="medallion" className="relative size-[1080px]">
      <Scene onReady={() => setTimeout(() => setReady(true), 1200)} />
    </div>
  )
}
