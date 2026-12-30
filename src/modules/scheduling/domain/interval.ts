/**
 * Half-open time intervals `[start, end)` in epoch milliseconds, the same
 * semantics as the database's `tstzrange(..., '[)')`: back-to-back sessions
 * (10:00–11:00 and 11:00–12:00) do not overlap.
 */
export type Interval = { readonly start: number; readonly end: number }

const MINUTE = 60_000

export function interval(start: Date | number, end: Date | number): Interval {
  const s = typeof start === 'number' ? start : start.getTime()
  const e = typeof end === 'number' ? end : end.getTime()
  if (!(e > s)) throw new RangeError('O fim precisa ser depois do início.')
  return { start: s, end: e }
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end
}

export function contains(outer: Interval, inner: Interval): boolean {
  return outer.start <= inner.start && inner.end <= outer.end
}

/**
 * What a session occupies on its resources: the real session plus the
 * preparation buffers before and after (docs/database.md §2.3).
 */
export function withBuffers(
  session: Interval,
  bufferBeforeMinutes: number,
  bufferAfterMinutes: number,
): Interval {
  return {
    start: session.start - bufferBeforeMinutes * MINUTE,
    end: session.end + bufferAfterMinutes * MINUTE,
  }
}

/** Sorted union of the intervals (touching intervals are joined). */
export function merge(list: readonly Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start)
  const out: Interval[] = []
  for (const i of sorted) {
    const last = out.at(-1)
    if (last && i.start <= last.end) {
      out[out.length - 1] = { start: last.start, end: Math.max(last.end, i.end) }
    } else {
      out.push(i)
    }
  }
  return out
}

/**
 * Highest number of intervals in force at the same instant: a shared
 * resource with capacity N accepts a new booking only if this stays ≤ N.
 * Ends sort before starts at the same instant because the intervals are
 * half-open.
 */
export function maxConcurrent(list: readonly Interval[]): number {
  const points: Array<[number, 1 | -1]> = []
  for (const i of list) points.push([i.start, 1], [i.end, -1])
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let now = 0
  let max = 0
  for (const [, d] of points) {
    now += d
    if (now > max) max = now
  }
  return max
}

export const minutes = (n: number): number => n * MINUTE
