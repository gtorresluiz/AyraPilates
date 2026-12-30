'use client'
import Link from 'next/link'
import { useRef, useState, useTransition, type PointerEvent } from 'react'
import { zonedToInstant } from '@/shared/time'
import { Notice, cn } from '@/shared/ui'
import { dragMoveAction, type AgendaFormState } from '../actions'

export type WeekBlock = {
  id: string
  version: number
  day: number
  /** Minutes after midnight, local time. */
  start: number
  duration: number
  title: string
  subtitle: string
  color: string | null
  movable: boolean
}

type Props = {
  days: { date: string; label: string; isToday: boolean }[]
  blocks: WeekBlock[]
  firstHour: number
  lastHour: number
  granularity: number
  timeZone: string
}

const PX_PER_MIN = 1
const DRAG_THRESHOLD = 6

const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

type Drag = { id: string; x0: number; y0: number; day: number; start: number; moved: boolean }

/**
 * Week grid. Blocks are links to the session page, where the keyboard and
 * form path for moving lives; with a pointer they can also be dragged to
 * another day or time. The drop goes through the same use case as the form,
 * so a conflict comes back as a message with the nearest free times.
 */
export function WeekGrid({ days, blocks, firstHour, lastHour, granularity, timeZone }: Props) {
  const grid = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [state, setState] = useState<AgendaFormState | null>(null)
  const [pending, start] = useTransition()
  const suppressClick = useRef(false)
  const top = firstHour * 60
  const height = (lastHour - firstHour) * 60 * PX_PER_MIN

  function target(e: PointerEvent, d: Drag, b: WeekBlock) {
    const box = grid.current?.getBoundingClientRect()
    if (!box) return { day: b.day, start: b.start }
    const col = box.width / days.length
    const day = Math.min(days.length - 1, Math.max(0, Math.floor((e.clientX - box.left) / col)))
    const raw = b.start + (e.clientY - d.y0) / PX_PER_MIN
    const snapped = Math.round(raw / granularity) * granularity
    const startMin = Math.min(lastHour * 60 - b.duration, Math.max(top, snapped))
    return { day, start: startMin }
  }

  function onDown(e: PointerEvent<HTMLAnchorElement>, b: WeekBlock) {
    // Touch keeps scrolling the grid; on touch screens the move form is the path.
    if (!b.movable || e.pointerType !== 'mouse' || e.button !== 0 || pending) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: b.id, x0: e.clientX, y0: e.clientY, day: b.day, start: b.start, moved: false })
  }

  function onMove(e: PointerEvent<HTMLAnchorElement>, b: WeekBlock) {
    if (!drag || drag.id !== b.id) return
    const moved =
      drag.moved || Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > DRAG_THRESHOLD
    if (!moved) return
    setDrag({ ...drag, ...target(e, drag, b), moved })
  }

  function onUp(b: WeekBlock) {
    const d = drag
    setDrag(null)
    if (!d || d.id !== b.id || !d.moved) return
    suppressClick.current = true
    if (d.day === b.day && d.start === b.start) return
    const date = days[d.day]?.date
    if (!date) return
    const iso = zonedToInstant(date, hhmm(d.start), timeZone).toISOString()
    start(async () => setState(await dragMoveAction(b.id, b.version, iso)))
  }

  return (
    <div className="flex flex-col gap-3">
      <div aria-live="polite">
        {pending ? <p className="text-sm text-ink-muted">Movendo…</p> : null}
        {state && state.status !== 'idle' && state.message && !pending ? (
          <Notice tone={state.status === 'error' ? 'error' : 'success'}>
            <p>{state.message}</p>
          </Notice>
        ) : null}
      </div>
      <p className="text-sm text-ink-muted">
        Arraste um horário para outro dia ou hora. Pelo teclado, abra a sessão e use “Mover”.
      </p>
      <div className="overflow-x-auto border border-rule bg-surface-raised">
        <div className="grid min-w-[56rem] grid-cols-[3.5rem_1fr]">
          <div aria-hidden="true" />
          <div
            className="grid border-b border-rule"
            style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
          >
            {days.map((d) => (
              <div
                key={d.date}
                className={cn(
                  'px-2 py-2 text-center text-sm capitalize',
                  d.isToday && 'font-semibold text-accent',
                )}
              >
                {d.label}
              </div>
            ))}
          </div>
          <div className="relative" style={{ height }} aria-hidden="true">
            {Array.from({ length: lastHour - firstHour }, (_, i) => (
              <span
                key={i}
                className="absolute right-2 -translate-y-2 text-xs text-ink-muted tabular"
                style={{ top: i * 60 * PX_PER_MIN }}
              >
                {hhmm((firstHour + i) * 60)}
              </span>
            ))}
          </div>
          <div
            ref={grid}
            className="relative grid"
            style={{
              height,
              gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`,
              backgroundImage:
                'repeating-linear-gradient(to bottom, var(--color-rule) 0 1px, transparent 1px 60px)',
            }}
          >
            {days.map((d) => (
              <ol
                key={d.date}
                aria-label={d.label}
                className={cn('relative border-l border-rule', d.isToday && 'bg-surface/60')}
              >
                {blocks
                  .filter(
                    (b) => (drag?.id === b.id && drag.moved ? drag.day : b.day) === days.indexOf(d),
                  )
                  .map((b) => {
                    const live = drag?.id === b.id && drag.moved ? drag : null
                    const s = live ? live.start : b.start
                    return (
                      <li
                        key={b.id}
                        className="absolute inset-x-0.5"
                        style={{ top: (s - top) * PX_PER_MIN, height: b.duration * PX_PER_MIN }}
                      >
                        <Link
                          href={`/admin/agenda/sessao/${b.id}`}
                          draggable={false}
                          onClick={(e) => {
                            if (suppressClick.current) {
                              e.preventDefault()
                              suppressClick.current = false
                            }
                          }}
                          onPointerDown={(e) => onDown(e, b)}
                          onPointerMove={(e) => onMove(e, b)}
                          onPointerUp={() => onUp(b)}
                          onPointerCancel={() => setDrag(null)}
                          className={cn(
                            'flex h-full flex-col overflow-hidden rounded-xs border-l-4 bg-surface-muted px-1.5 py-1 text-xs leading-tight',
                            b.movable && 'cursor-grab',
                            live && 'z-10 cursor-grabbing shadow-lg ring-2 ring-focus',
                          )}
                          style={{ borderLeftColor: b.color ?? 'var(--color-ink)' }}
                        >
                          <span className="font-medium tabular">
                            {hhmm(s)} {b.title}
                          </span>
                          <span className="truncate text-ink-muted">{b.subtitle}</span>
                        </Link>
                      </li>
                    )
                  })}
              </ol>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
