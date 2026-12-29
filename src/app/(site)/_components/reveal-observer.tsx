'use client'
import { useEffect } from 'react'

/**
 * Arms the arch reveal after hydration. Elements below the fold start closed
 * (data-reveal="pending") and open when they enter the viewport; elements
 * already visible are left alone, so nothing flashes. Reduced motion: no-op.
 */
export function RevealObserver() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const items = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal="auto"]'))
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          const el = e.target as HTMLElement
          requestAnimationFrame(() => (el.dataset.reveal = 'open'))
          io.unobserve(el)
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    for (const el of items) {
      const r = el.getBoundingClientRect()
      if (r.top < window.innerHeight) continue
      el.dataset.reveal = 'pending'
      io.observe(el)
    }
    return () => io.disconnect()
  }, [])
  return null
}
