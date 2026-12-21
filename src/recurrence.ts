import {
  addDays,
  addMonths,
  addYears,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInCalendarYears,
  format,
  getDay,
  parseISO,
} from 'date-fns'
// Types only: model.ts imports this module for toggleTask.
import type { Day, Task } from './model'

type Rule = Pick<Task, 'date' | 'repeat' | 'interval' | 'anchor'>
const ymd = (d: Date): Day => format(d, 'yyyy-MM-dd')
const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}
const clockOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** How many days, weeks, months or years apart repeats fall: 1 unless set. Weekdays always step a day. */
export function intervalOf(t: Pick<Task, 'repeat' | 'interval'>) {
  const n = Math.floor(t.interval ?? 1)
  return t.repeat === 'weekdays' || !Number.isFinite(n) || n < 1 ? 1 : n
}
/** The day the series counts from, so a monthly task on the 31st comes back on the 31st after February. */
export const anchorOf = (t: Rule & { date: Day }) =>
  t.anchor && t.anchor <= t.date ? t.anchor : t.date

/** Whether the series falls on `d`, its own date or a later one. */
export function fallsOn(t: Rule, d: Day): boolean {
  if (!t.date || t.repeat === 'none' || d < t.date) return false
  const from = parseISO(anchorOf({ ...t, date: t.date })),
    on = parseISO(d),
    n = intervalOf(t)
  switch (t.repeat) {
    case 'daily':
      return differenceInCalendarDays(on, from) % n === 0
    case 'weekly':
      return differenceInCalendarDays(on, from) % (7 * n) === 0
    case 'weekdays':
      return getDay(on) > 0 && getDay(on) < 6
    case 'monthly': {
      const k = differenceInCalendarMonths(on, from)
      return k % n === 0 && ymd(addMonths(from, k)) === d
    }
    case 'yearly': {
      const k = differenceInCalendarYears(on, from)
      return k % n === 0 && ymd(addYears(from, k)) === d
    }
  }
}

/** The first day after `after` the series falls on, or null for a task that doesn't repeat. */
export function nextAfter(t: Rule, after: Day): Day | null {
  if (!t.date || t.repeat === 'none') return null
  const from = parseISO(anchorOf({ ...t, date: t.date })),
    n = intervalOf(t)
  switch (t.repeat) {
    case 'daily':
    case 'weekly': {
      const step = t.repeat === 'daily' ? n : 7 * n
      const k = Math.max(0, Math.floor(differenceInCalendarDays(parseISO(after), from) / step) + 1)
      return ymd(addDays(from, k * step))
    }
    case 'weekdays': {
      let next = addDays(parseISO(after), 1)
      while ([0, 6].includes(next.getDay())) next = addDays(next, 1)
      return ymd(next)
    }
    case 'monthly':
    case 'yearly': {
      // Each repeat counts from the anchor, so a short month clamps one repeat and not the rest.
      const add = t.repeat === 'monthly' ? addMonths : addYears
      const apart = (t.repeat === 'monthly' ? differenceInCalendarMonths : differenceInCalendarYears)(
        parseISO(after),
        from,
      )
      let k = Math.max(0, Math.floor(apart / n)) * n
      while (ymd(add(from, k)) <= after) k += n
      return ymd(add(from, k))
    }
  }
}

/** The task repeating by `repeat` every `interval` units, counted from its own date. */
export function withRepeat(t: Task, repeat: Task['repeat'], interval = 1): Task {
  const { interval: _interval, anchor, ...rest } = t
  const n = repeat === 'none' ? 1 : intervalOf({ repeat, interval })
  const next: Task = n > 1 ? { ...rest, repeat, interval: n } : { ...rest, repeat }
  // Picking the rule it already has keeps the day the series counts from.
  return anchor && repeat === t.repeat && n === intervalOf(t) ? { ...next, anchor } : next
}

/** Minutes from a timed task's start to its end, across midnight and days, or null without an end time. */
export function lengthOf(t: Pick<Task, 'date' | 'time' | 'endDate' | 'endTime'>): number | null {
  if (!t.time || !t.endTime) return null
  const days = t.date && t.endDate ? differenceInCalendarDays(parseISO(t.endDate), parseISO(t.date)) : 0
  const n = days * 1440 + minutesOf(t.endTime) - minutesOf(t.time)
  // An end before the start on the same day, as older data has, runs past midnight.
  return n > 0 ? n : ((n % 1440) + 1440) % 1440 || null
}

/**
 * The task starting on `date` at `time` (its own time when left out), keeping its length, or the days
 * an all-day span covers. Going all day keeps the days a span of a day or more covers, so an overnight
 * task becomes one day. A new date restarts its repeats there.
 */
export function moveTo(t: Task, date: Day, time: string | null = t.time): Task {
  const length = lengthOf(t)
  const days = t.date && t.endDate ? differenceInCalendarDays(parseISO(t.endDate), parseISO(t.date)) : 0
  const { endDate: _endDate, endTime: _endTime, anchor, ...rest } = t
  const next: Task = { ...rest, date, time }
  if (anchor && date === t.date) next.anchor = anchor
  if (length !== null && time) {
    const end = minutesOf(time) + length
    next.endTime = clockOf(end % 1440)
    next.endDate = ymd(addDays(parseISO(date), Math.floor(end / 1440)))
  } else if (days > 0 && (length === null || length >= 1440))
    next.endDate = ymd(addDays(parseISO(date), days))
  return next
}

/** Off the calendar: no date drops the time, end, reminder and repeat that hang off it. */
export function undated(t: Task): Task {
  const { endDate: _endDate, endTime: _endTime, anchor: _anchor, interval: _interval, ...rest } = t
  return { ...rest, date: null, time: null, reminder: null, repeat: 'none' }
}
