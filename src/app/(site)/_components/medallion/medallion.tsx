'use client'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/shared/ui'

const Scene = dynamic(() => import('./scene'), { ssr: false })

type Nav = Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number }

/** WebGL only where it will be smooth and welcome (design-direction: regras técnicas). */
function canRender3D(): boolean {
  const nav = navigator as Nav
  if (nav.connection?.saveData) return false
  if ((nav.deviceMemory ?? 8) <= 2) return false
  if (nav.hardwareConcurrency <= 4 && window.innerWidth < 768) return false
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * Static render of the medallion first (also the no-WebGL fallback); the 3D
 * scene loads when the arch nears the viewport and the browser is idle.
 */
export function Medallion({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [load, setLoad] = useState(false)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const el = host.current
    if (!el || !canRender3D()) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return
        io.disconnect()
        const go = () => setLoad(true)
        if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 1500 })
        else setTimeout(go, 200)
      },
      { rootMargin: '200px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div
      ref={host}
      role="img"
      aria-label="Medalhão cor creme com a logo da Ayra em relevo"
      className={cn('relative aspect-square', className)}
    >
      <picture
        className={cn('absolute inset-0 transition-opacity duration-700', ready && 'opacity-0')}
      >
        <source
          type="image/avif"
          srcSet="/media/medalhao-640.avif 640w, /media/medalhao-1080.avif 1080w"
          sizes="(min-width: 768px) 40vw, 80vw"
        />
        <img
          src="/media/medalhao-1080.webp"
          alt=""
          width={1080}
          height={1080}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain"
        />
      </picture>
      {load ? <Scene onReady={() => setTimeout(() => setReady(true), 300)} /> : null}
    </div>
  )
}
