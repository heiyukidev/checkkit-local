import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  getDate,
  getDay,
  isLeapYear,
  parseISO,
  startOfMonth,
} from 'date-fns'
import { day, type Countdown, type Day, type Prefs, type Task } from './model'
import { ALL_DAY_REMINDER } from './editor-dates'
import { fallsOn, moveTo, undated } from './recurrence'

/** The calendar's layouts. The week agenda is the default, as in the reference. */
export type CalendarView = 'agenda' | 'day' | 'week' | 'month' | 'schedule' | 'year' | 'threeDay'
export const calendarViews: readonly CalendarView[] = [
  'agenda',
  'day',
  'week',
  'month',
  'schedule',
  'year',
  'threeDay',
]
export type WeekStart = Prefs['weekStart']

// Calendar choices live in prefs so they survive a tab switch, which resets panel, fields and date.
export const viewOf = (p: Prefs): CalendarView =>
  calendarViews.find((v) => v === p.calendarView) ?? 'agenda'
/** '' for every task, 'list:<id>' or 'tag:<name>' for one list or tag. */
export const filterOf = (p: Prefs): string =>
  typeof p.calendarFilter === 'string' ? p.calendarFilter : ''
export const completedShown = (p: Prefs): boolean =>
  typeof p.calendarCompleted === 'boolean' ? p.calendarCompleted : p.showCompleted
export const hintShown = (p: Prefs): boolean => p.calendarHint !== true

const at = (d: Day) => parseISO(d)
export const shift = (d: Day, days: number): Day => day(addDays(at(d), days))
export const shiftMonth = (d: Day, months: number): Day => day(addMonths(at(d), months))
export const dayOfMonth = (d: Day) => getDate(at(d))
export const sameMonth = (a: Day, b: Day) => a.slice(0, 7) === b.slice(0, 7)
export const fmt = (d: Day, pattern: string) => format(at(d), pattern)

/** The seven days of the week holding `d`, starting on the user's first day of the week. */
export function weekOf(d: Day, start: WeekStart): Day[] {
  const first = shift(d, -((getDay(at(d)) - start + 7) % 7))
  return Array.from({ length: 7 }, (_, i) => shift(first, i))
}
/** The weeks covering the month of `d`; `rows` pads to a fixed count so a picker keeps its height. */
export function monthGrid(d: Day, start: WeekStart, rows = 0): Day[][] {
  const last = day(endOfMonth(at(d)))
  const weeks: Day[][] = []
  for (
    let first = weekOf(day(startOfMonth(at(d))), start)[0];
    first <= last || weeks.length < rows;
    first = shift(first, 7)
  )
    weeks.push(weekOf(first, start))
  return weeks
}
/** The week agenda: the selected day through the end of its week. */
export const agendaDays = (selected: Day, start: WeekStart) =>
  weekOf(selected, start).filter((d) => d >= selected)

/**
 * Whether a task shows on `d`: its due day, a later day of a multi-day span, or a later repeat of an open
 * task. A `succeeded` task, one that handed its series to a live successor as a reopened one has, shows only
 * as itself.
 */
export function occurs(t: Task, d: Day, succeeded = false): 'due' | 'span' | 'repeat' | null {
  if (!t.date || d < t.date) return null
  if (d === t.date) return 'due'
  if (t.endDate && d <= t.endDate) return 'span'
  return !t.completed && !succeeded && fallsOn(t, d) ? 'repeat' : null
}
/** Tasks whose series a successor carries on, the same test ticking one off uses before it adds one. */
export const predecessorIds = (tasks: Task[]) =>
  new Set(tasks.flatMap((t) => (t.successorOf && !t.deleted ? [t.successorOf] : [])))
export type Entry = { task: Task; kind: 'due' | 'span' | 'repeat' }
export type Shown = { filter: string; completed: boolean; succeeded: ReadonlySet<string> }
export function matches(t: Task, filter: string) {
  if (filter.startsWith('list:')) return t.list === filter.slice(5)
  if (filter.startsWith('tag:')) return t.tags.includes(filter.slice(4))
  return true
}
const shown = (t: Task, o: Shown) => !t.deleted && (o.completed || !t.completed) && matches(t, o.filter)
// Done last, then all-day before timed, timed by time, then priority and age.
const order = (a: Task, b: Task) =>
  Number(!!a.completed) - Number(!!b.completed) ||
  (a.time ?? '').localeCompare(b.time ?? '') ||
  b.priority - a.priority ||
  a.created - b.created
export function entriesOn(tasks: Task[], d: Day, o: Shown): Entry[] {
  const out: Entry[] = []
  for (const task of tasks) {
    const kind = shown(task, o) ? occurs(task, d, o.succeeded.has(task.id)) : null
    if (kind) out.push({ task, kind })
  }
  return out.sort((a, b) => order(a.task, b.task))
}
/** Open tasks whose due day, and span, ended before today. */
export const overdue = (tasks: Task[], today: Day, filter: string) =>
  tasks
    .filter(
      (t) =>
        !t.deleted && !t.completed && !!t.date && (t.endDate ?? t.date) < today && matches(t, filter),
    )
    .sort(order)

export function dayLabel(d: Day, today: Day) {
  const diff = differenceInCalendarDays(at(d), at(today))
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return fmt(d, d.slice(0, 4) === today.slice(0, 4) ? 'EEE, MMM d' : 'EEE, MMM d, yyyy')
}
export const minutes = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}
const clock = (total: number) => {
  const m = Math.max(0, Math.min(total, 1439))
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
/** 9:00AM, as the reference shows it, or 09:00 with the 24-hour clock. */
export function timeLabel(time: string, time24: boolean) {
  if (time24) return time
  const total = minutes(time),
    h = Math.floor(total / 60)
  return (h % 12 || 12) + ':' + String(total % 60).padStart(2, '0') + (h < 12 ? 'AM' : 'PM')
}
export const hourLabel = (hour: number, time24: boolean) =>
  time24 ? String(hour).padStart(2, '0') + ':00' : (hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM')
/** Reads 9, 9:30, 09:30, 930, 9pm or 9:30 pm as HH:mm, or null. */
export function parseTime(input: string): string | null {
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*(am|pm)?$/i.exec(input.trim())
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2] ?? 0)
  const half = m[3]?.toLowerCase()
  if (half && (h < 1 || h > 12)) return null
  if (half) h = (h % 12) + (half === 'pm' ? 12 : 0)
  return h < 24 && min < 60 ? clock(h * 60 + min) : null
}

/** A timed task placed on the timeline, one dp per minute, side by side with those it overlaps. */
export type Block = { task: Task; top: number; height: number; lane: number; lanes: number }
export function layout(tasks: Task[]): Block[] {
  const items = tasks
    .filter((t) => t.time)
    .map((task) => {
      const top = minutes(task.time!)
      const end =
        task.endTime && (!task.endDate || task.endDate === task.date) ? minutes(task.endTime) : top + 60
      return { task, top, end: Math.min(1440, end > top ? end : top + 60), lane: 0 }
    })
    .sort((a, b) => a.top - b.top || b.end - a.end)
  const out: Block[] = []
  let cluster: typeof items = [],
    lanes: number[] = [],
    until = -1
  const flush = () => {
    for (const i of cluster)
      out.push({
        task: i.task,
        top: i.top,
        height: Math.max(22, i.end - i.top),
        lane: i.lane,
        lanes: lanes.length,
      })
    cluster = []
    lanes = []
  }
  for (const item of items) {
    if (item.top >= until) flush()
    const free = lanes.findIndex((end) => end <= item.top)
    item.lane = free < 0 ? lanes.length : free
    lanes[item.lane] = item.end
    until = Math.max(until, item.end)
    cluster.push(item)
  }
  flush()
  return out
}

/** Moves a task to `date` and `time` (its own when left out), keeping its span and length, or off the calendar. */
export function reschedule(tasks: Task[], id: string, date: Day | null, time?: string | null): Task[] {
  return tasks.map((t) => {
    if (t.id !== id) return t
    if (date === null) return undated(t)
    const next = moveTo(t, date, time)
    if (t.time && !next.time && t.reminder !== null) next.reminder = ALL_DAY_REMINDER
    if (!t.time && next.time) next.reminder = 0
    return next
  })
}

/** Eisenhower quadrants, by priority as TickTick sorts them by default. */
export const quadrants = [
  { priority: 3, numeral: 'I', name: 'Urgent & Important', color: '#f45b61' },
  { priority: 2, numeral: 'II', name: 'Not Urgent & Important', color: '#f9b147' },
  { priority: 1, numeral: 'III', name: 'Urgent & Unimportant', color: '#4772fa' },
  { priority: 0, numeral: 'IV', name: 'Not Urgent & Unimportant', color: '#35b77f' },
] as const
export const quadrantTasks = (tasks: Task[], priority: number) =>
  tasks
    .filter((t) => !t.deleted && !t.completed && t.kind !== 'note' && t.priority === priority)
    .sort(
      (a, b) =>
        (a.date ?? '9999').localeCompare(b.date ?? '9999') ||
        (a.time ?? '').localeCompare(b.time ?? '') ||
        b.created - a.created,
    )

/** The day a countdown counts to: its date, or for a yearly one the next anniversary from today (Feb 29 falls on Feb 28). */
export function countdownDate(cd: Countdown, today: Day): Day {
  if (!cd.yearly || cd.date >= today) return cd.date
  const [, month, date] = cd.date.split('-')
  const on = (year: number) =>
    year +
    '-' +
    month +
    '-' +
    (month === '02' && date === '29' && !isLeapYear(new Date(year, 1, 1)) ? '28' : date)
  const year = Number(today.slice(0, 4))
  return on(year) >= today ? on(year) : on(year + 1)
}
export const daysLeft = (cd: Countdown, today: Day) =>
  differenceInCalendarDays(at(countdownDate(cd, today)), at(today))
