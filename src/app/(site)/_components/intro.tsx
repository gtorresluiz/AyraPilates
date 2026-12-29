'use client'
import { useEffect, useRef, useState } from 'react'
import { carriageEasing } from './spring'

const KEY = 'ayra:intro-seen'

/**
 * Logo entrance (design-direction: entrada com a logo). At most 1.8 s, once
 * per session, skipped on reduced motion, interrupted by any key, pointer,
 * touch or scroll. Mounted after hydration only; the server-rendered page is
 * underneath from the first frame. aria-hidden and pointer-events: none.
 *
 *  0–0.35 s  a hairline draws left to right (the crossbar of the "A")
 *  0.3–0.9 s the wordmark fills in from the left, stroke by stroke
 *  0.9–1.8 s it travels on the carriage spring to the header logo (FLIP)
 *            while the cream veil lifts
 */
export function Intro() {
  const [show, setShow] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLImageElement>(null)
  const rule = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    try {
      if (sessionStorage.getItem(KEY)) return
      sessionStorage.setItem(KEY, '1')
    } catch {
      return
    }
    // Next frame: never a synchronous state change inside the effect.
    const id = requestAnimationFrame(() => setShow(true))
    return () => cancelAnimationFrame(id)
  }, [])

  useEffect(() => {
    if (!show || !root.current || !word.current || !rule.current) return
    const target = document.querySelector<HTMLElement>('[data-intro-target]')
    const veil = root.current
    const w = word.current
    const line = rule.current
    if (target) target.style.opacity = '0'

    const animations: Animation[] = []
    const finish = () => {
      for (const a of animations) a.cancel()
      if (target) target.style.opacity = ''
      setShow(false)
    }

    animations.push(
      line.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
        duration: 350,
        easing: 'cubic-bezier(0.22, 0.9, 0.24, 1)',
        fill: 'both',
      }),
      w.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)' }], {
        delay: 300,
        duration: 600,
        easing: 'cubic-bezier(0.5, 0, 0.3, 1)',
        fill: 'both',
      }),
    )

    // FLIP to the header logo.
    const from = w.getBoundingClientRect()
    const to = target?.getBoundingClientRect()
    if (to && from.width > 0) {
      const dx = to.left + to.width / 2 - (from.left + from.width / 2)
      const dy = to.top + to.height / 2 - (from.top + from.height / 2)
      const s = to.width / from.width
      const travel = { delay: 900, duration: 900, easing: carriageEasing(), fill: 'both' as const }
      animations.push(
        w.animate(
          [
            { transform: 'translate(0, 0) scale(1)' },
            { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
          ],
          travel,
        ),
        line.animate([{ opacity: 1 }, { opacity: 0 }], { ...travel, duration: 300 }),
        veil.animate(
          [
            { backgroundColor: 'rgb(241 241 232 / 1)' },
            { backgroundColor: 'rgb(241 241 232 / 0)' },
          ],
          travel,
        ),
      )
    }

    const last = animations[animations.length - 1]
    last?.finished.then(finish, () => undefined)

    const events = ['keydown', 'pointerdown', 'wheel', 'touchstart', 'scroll'] as const
    for (const e of events) window.addEventListener(e, finish, { once: true, passive: true })
    return () => {
      for (const e of events) window.removeEventListener(e, finish)
      for (const a of animations) a.cancel()
      if (target) target.style.opacity = ''
    }
  }, [show])

  if (!show) return null
  return (
    <div
      ref={root}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-surface"
    >
      <div className="relative flex w-[min(78vw,720px)] flex-col items-stretch">
        {/* eslint-disable-next-line @next/next/no-img-element -- same cached file as the header */}
        <img
          ref={word}
          src="/brand/ayra-wordmark.svg"
          alt=""
          width={857}
          height={235}
          className="h-auto w-full origin-center"
        />
        <div ref={rule} className="mt-6 h-px origin-left bg-ink" />
      </div>
    </div>
  )
}
