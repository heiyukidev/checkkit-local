import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns'
import { day, type Day, type Task } from './model'

/** `09:00` as TickTick shows it: `9:00AM`, or `09:00` on a 24-hour clock. */
export function timeLabel(time: string, time24: boolean) {
  const [h, m] = time.split(':').map(Number)
  return time24 ? time : `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'AM' : 'PM'}`
}

/** Minutes after midnight as `HH:mm`, wrapped into the day. */
export const clockOf = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

const word = (date: Day, now: number) =>
  (({ [-1]: 'Yesterday', 0: 'Today', 1: 'Tomorrow' }) as Record<number, string>)[
    differenceInCalendarDays(parseISO(date), now)
  ]
const sameYear = (date: Day, now: number) =>
  parseISO(date).getFullYear() === new Date(now).getFullYear()
const times = (t: Pick<Task, 'time' | 'endTime'>, time24: boolean) =>
  t.time ? timeLabel(t.time, time24) + (t.endTime ? ' - ' + timeLabel(t.endTime, time24) : '') : ''

/** The quick-add chip: `Today`, `Tomorrow, 9:00AM`, `Dec 15` or `Dec 15, 2027`. */
export function chipLabel(t: Pick<Task, 'date' | 'time' | 'endTime'>, now: number, time24: boolean) {
  if (!t.date) return ''
  const d =
    word(t.date, now) ?? format(parseISO(t.date), sameYear(t.date, now) ? 'MMM d' : 'MMM d, yyyy')
  return [d, times(t, time24)].filter(Boolean).join(', ')
}

/** The detail sheet's date line: `Tomorrow, Dec 13, 9:00AM` or `Mon, Dec 14`. */
export function dateLabel(t: Pick<Task, 'date' | 'time' | 'endTime'>, now: number, time24: boolean) {
  if (!t.date) return ''
  const d = parseISO(t.date)
  const head = word(t.date, now) ?? format(d, 'EEE')
  return [head, format(d, sameYear(t.date, now) ? 'MMM d' : 'MMM d, yyyy'), times(t, time24)]
    .filter(Boolean)
    .join(', ')
}

/** Past its day, or past its time today, and still open. */
export function overdue(t: Pick<Task, 'date' | 'time' | 'completed'>, now: number) {
  if (!t.date || t.completed) return false
  const diff = differenceInCalendarDays(parseISO(t.date), now)
  if (diff !== 0) return diff < 0
  if (!t.time) return false
  const d = new Date(now)
  return minutesOf(t.time) < d.getHours() * 60 + d.getMinutes()
}

/** The weeks shown for `month` (`yyyy-MM`), each seven days from `weekStart` (0 Sunday, 1 Monday, 6 Saturday). */
export function monthGrid(month: string, weekStart: 0 | 1 | 6): Day[][] {
  const first = parseISO(month + '-01')
  let cursor = startOfWeek(first, { weekStartsOn: weekStart })
  const weeks: Day[][] = []
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => day(addDays(cursor, i))))
    cursor = addDays(cursor, 7)
  } while (cursor.getMonth() === first.getMonth())
  return weeks
}

export function weekdayHeads(weekStart: 0 | 1 | 6) {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  return Array.from({ length: 7 }, (_, i) => names[(weekStart + i) % 7])
}

/**
 * Reminders are minutes before the task starts. A timed task starts at its time; an all-day task
 * at midnight of its date, so "On the day (9:00AM)" is -540 and "1 day early (9:00AM)" is 900.
 */
export const reminderChoices = (timed: boolean) =>
  timed ? [0, 5, 30, 60, 1440] : [-540, 900, 2340, 9540]
export const ALL_DAY_REMINDER = -540

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
export function reminderLabel(minutes: number, timed: boolean, time24: boolean) {
  if (timed) {
    if (minutes === 0) return 'On time'
    const n = Math.abs(minutes),
      when = minutes > 0 ? 'early' : 'later'
    if (n % 10080 === 0) return `${plural(n / 10080, 'week')} ${when}`
    if (n % 1440 === 0) return `${plural(n / 1440, 'day')} ${when}`
    if (n % 60 === 0) return `${plural(n / 60, 'hour')} ${when}`
    return `${plural(n, 'minute')} ${when}`
  }
  const fire = -minutes
  const offset = Math.floor(fire / 1440)
  const at = timeLabel(clockOf(fire - offset * 1440), time24)
  if (offset === 0) return `On the day (${at})`
  if (offset === -7) return `1 week early (${at})`
  return `${plural(Math.abs(offset), 'day')} ${offset < 0 ? 'early' : 'later'} (${at})`
}

/** `Weekly (Mon)`, or with an interval `Every 2 weeks (Mon)`. `date` is the day the series counts from. */
export function repeatLabel(repeat: Task['repeat'], date: Day | null, interval = 1) {
  const d = date ? parseISO(date) : null
  const n = Math.max(1, Math.floor(interval))
  const units = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' } as const
  if (n > 1 && repeat in units) {
    const on = {
      daily: '',
      weekly: " '('EEE')'",
      monthly: " '(on day' d')'",
      yearly: " '('MMM d')'",
    }[repeat as keyof typeof units]
    return `Every ${n} ${units[repeat as keyof typeof units]}${d && on ? format(d, on) : ''}`
  }
  switch (repeat) {
    case 'none':
      return 'None'
    case 'daily':
      return 'Daily'
    case 'weekdays':
      return 'Weekdays (Mon - Fri)'
    case 'weekly':
      return d ? `Weekly (${format(d, 'EEE')})` : 'Weekly'
    case 'monthly':
      return d ? `Monthly (on day ${format(d, 'd')})` : 'Monthly'
    case 'yearly':
      return d ? `Yearly (${format(d, 'MMM d')})` : 'Yearly'
  }
}
