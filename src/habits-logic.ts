import { addDays, differenceInCalendarDays, getDaysInMonth, isValid, parseISO } from 'date-fns'
import { day, type Day, type Habit } from './model'

export const sections = ['Morning', 'Afternoon', 'Night', 'Others'] as const
export const everyDay = [0, 1, 2, 3, 4, 5, 6]
export const shift = (d: Day, n: number) => day(addDays(parseISO(d), n))
export const isDay = (s: string | undefined): s is Day =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && isValid(parseISO(s))
/** The seven days of the week holding `d`, starting on `weekStart` (0 Sunday, 1 Monday, 6 Saturday). */
export function weekOf(d: Day, weekStart: number): Day[] {
  const date = parseISO(d)
  const back = (date.getDay() - weekStart + 7) % 7
  return Array.from({ length: 7 }, (_, i) => day(addDays(date, i - back)))
}
/** The cells of a month grid for 'yyyy-MM': leading and trailing blanks are null. */
export function monthCells(month: string, weekStart: number): (Day | null)[] {
  const first = parseISO(month + '-01')
  const cells: (Day | null)[] = Array.from({ length: (first.getDay() - weekStart + 7) % 7 }, () => null)
  for (let i = 0; i < getDaysInMonth(first); i++) cells.push(day(addDays(first, i)))
  while (cells.length % 7) cells.push(null)
  return cells
}
/** The sections habits group under: the built-in ones, then those added in the editor (Prefs.habitSections), with Others last. */
export function habitSections(added: unknown): string[] {
  const extra = Array.isArray(added)
    ? added.filter(
        (s): s is string =>
          typeof s === 'string' && !!s.trim() && !(sections as readonly string[]).includes(s),
      )
    : []
  return [...sections.slice(0, 3), ...new Set(extra), 'Others']
}
export const sectionOf = (h: Habit, all: readonly string[] = sections) =>
  all.includes(h.section) ? h.section : 'Others'
export const goalOf = (h: Habit) => Math.max(1, Math.floor(h.goal) || 1)
export const amount = (h: Habit, d: Day) => h.logs[d] ?? 0
export const habitDone = (h: Habit, d: Day) => amount(h, d) >= goalOf(h)
export const habitSkipped = (h: Habit, d: Day) => !!h.skips?.includes(d)
/** Mark or clear a skip on `d`. Logs and notes stay as they are. */
export function setSkip(h: Habit, d: Day, on: boolean): Habit {
  const rest = (h.skips ?? []).filter((x) => x !== d)
  const skips = on ? [...rest, d].sort() : rest
  const { skips: _, ...base } = h
  return skips.length ? { ...base, skips } : base
}

/** Whether the habit's schedule asks for it on `d`, archived or not. */
function scheduled(h: Habit, d: Day, weekStart: number): boolean {
  if (d < h.start || (h.end !== undefined && d > h.end) || habitSkipped(h, d)) return false
  if (h.interval && h.interval > 1)
    return differenceInCalendarDays(parseISO(d), parseISO(h.start)) % h.interval === 0
  if (h.weekly && h.weekly < 7)
    return (
      amount(h, d) > 0 ||
      weekOf(d, weekStart).filter((x) => x !== d && habitDone(h, x)).length < h.weekly
    )
  return h.days.length === 0 || h.days.includes(parseISO(d).getDay())
}
/**
 * Whether an active habit shows on `d`. `days` holds getDay() values, empty meaning every day.
 * `interval` counts from `start`. A weekly target keeps the habit due until that many days of
 * the week are done; the week starts on Sunday unless `weekStart` says otherwise.
 */
export function habitDue(h: Habit, d: Day, weekStart = 0): boolean {
  return !h.archived && scheduled(h, d, weekStart)
}

/** Progress on a skipped day takes the skip back. */
export function setLog(h: Habit, d: Day, value: number): Habit {
  const { [d]: _, ...logs } = h.logs
  const base = value > 0 && habitSkipped(h, d) ? setSkip(h, d, false) : h
  return { ...base, logs: value > 0 ? { ...logs, [d]: value } : logs }
}
export function setNote(h: Habit, d: Day, note: string): Habit {
  const { [d]: _, ...notes } = h.notes ?? {}
  return { ...h, notes: note.trim() ? { ...notes, [d]: note.trim() } : notes }
}
/** One tap on the habit: a yes/no habit toggles, an amount habit adds one, and a finished day resets. */
export function checkIn(h: Habit, d: Day): Habit {
  const v = amount(h, d)
  return setLog(h, d, v >= goalOf(h) ? 0 : v + 1)
}
export const replaceHabit = (list: Habit[], h: Habit) => list.map((x) => (x.id === h.id ? h : x))
export const totalDays = (h: Habit) => Object.keys(h.logs).filter((d) => habitDone(h, d)).length

export type Streaks = { current: number; best: number; unit: 'Days' | 'Weeks' }
/** Streaks up to `today`. Today unfinished doesn't break one yet; a weekly target counts weeks. */
export function streaks(h: Habit, today: Day, weekStart = 0): Streaks {
  const done = Object.keys(h.logs)
    .filter((d) => habitDone(h, d) && d >= h.start && d <= today)
    .sort()
  let current = 0,
    best = 0
  if (h.weekly && h.weekly < 7 && !(h.interval && h.interval > 1)) {
    if (!done.length) return { current, best, unit: 'Weeks' }
    const now = weekOf(today, weekStart)[0]
    for (let w = weekOf(done[0], weekStart)[0]; w <= now; w = shift(w, 7)) {
      if (weekOf(w, weekStart).filter((d) => d <= today && habitDone(h, d)).length >= h.weekly)
        best = Math.max(best, ++current)
      else if (w !== now) current = 0
    }
    return { current, best, unit: 'Weeks' }
  }
  if (!done.length) return { current, best, unit: 'Days' }
  for (let d = done[0]; d <= today; d = shift(d, 1)) {
    if (habitDone(h, d)) best = Math.max(best, ++current)
    else if (d !== today && scheduled(h, d, weekStart)) current = 0
  }
  return { current, best, unit: 'Days' }
}
/** Check-ins and the share of scheduled days done in month 'yyyy-MM', counting no day after `today`. */
export function monthStats(h: Habit, month: string, today: Day, weekStart = 0) {
  let done = 0,
    due = 0
  for (const d of monthCells(month, weekStart))
    if (d && d <= today) {
      const finished = habitDone(h, d)
      if (finished) done++
      if (finished || scheduled(h, d, weekStart)) due++
    }
  return { done, due, rate: due ? Math.round((done / due) * 100) : 0 }
}

/** 'H:mm', 'HH:mm' or 'HHmm' as 'HH:mm', or null when it isn't a time of day. */
export function parseTime(s: string): string | null {
  const m = /^\s*(\d{1,2}):?(\d{2})\s*$/.exec(s)
  if (!m) return null
  const h = Number(m[1]),
    min = Number(m[2])
  return h < 24 && min < 60 ? String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0') : null
}
export function formatTime(t: string, time24: boolean) {
  if (time24) return t
  const [h, min] = t.split(':').map(Number)
  return `${h! % 12 || 12}:${String(min).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`
}
const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const weekdayOrder = (weekStart: number) => everyDay.map((i) => (weekStart + i) % 7)
export function frequencyLabel(h: Pick<Habit, 'days' | 'weekly' | 'interval'>, weekStart = 0) {
  if (h.interval && h.interval > 1) return `Every ${h.interval} days`
  if (h.weekly && h.weekly < 7) return `${h.weekly} ${h.weekly === 1 ? 'day' : 'days'} per week`
  const days = [...new Set(h.days)].sort()
  if (!days.length || days.length === 7) return 'Daily'
  if (days.join() === '1,2,3,4,5') return 'Weekdays'
  if (days.join() === '0,6') return 'Weekends'
  return weekdayOrder(weekStart)
    .filter((i) => days.includes(i))
    .map((i) => names[i])
    .join(', ')
}
export const goalLabel = (goal: number, unit: string) =>
  goal > 1 ? `${goal} ${unit} daily` : 'Achieve it all'

/** The editor's form state: every value is a string kept in Model.fields. */
export type HabitForm = {
  id: string
  name: string
  quote: string
  icon: string
  color: string
  freq: 'days' | 'weekly' | 'interval'
  days: string
  weekly: string
  interval: string
  goal: string
  unit: string
  start: Day
  target: string
  section: string
  reminder: string
  additionalTimes: string
  constant: string
  logPrompt: string
  back: string
}
export type HabitSeed = Pick<Habit, 'name' | 'icon' | 'color'> & Partial<Habit>
export function habitForm(h: HabitSeed, today: Day, back: string): HabitForm {
  const freq = h.interval && h.interval > 1 ? 'interval' : h.weekly && h.weekly < 7 ? 'weekly' : 'days'
  const start = h.start ?? today
  return {
    id: h.id ?? '',
    name: h.name,
    quote: h.quote ?? '',
    icon: h.icon,
    color: h.color,
    freq,
    days: (freq === 'days' && h.days?.length ? h.days : everyDay).join(','),
    weekly: String(h.weekly && h.weekly < 7 ? h.weekly : 3),
    interval: String(h.interval && h.interval > 1 ? h.interval : 2),
    goal: String(Math.max(1, h.goal ?? 1)),
    unit: h.unit || 'Count',
    start,
    target: h.end ? String(differenceInCalendarDays(parseISO(h.end), parseISO(start)) + 1) : '',
    section: h.section ?? 'Others',
    reminder: h.reminder ?? '',
    constant: h.constant ? '1' : '',
    logPrompt: h.logPrompt ? '1' : '',
    additionalTimes: (h.reminders ?? []).filter((t) => t !== h.reminder).join(','),
    back,
  }
}
const int = (s: string | undefined) => (/^\d+$/.test((s ?? '').trim()) ? Number(s) : NaN)
export const parseDays = (s: string | undefined) =>
  (s ?? '')
    .split(',')
    .filter((x) => /^[0-6]$/.test(x))
    .map(Number)
    .sort()
/** The habit the editor's fields describe, keeping an existing habit's logs and notes, or the message to show. */
export function habitFromForm(
  f: Record<string, string>,
  existing: Habit | undefined,
  id: string,
  today: Day,
  allowed: readonly string[] = sections,
): Habit | string {
  const name = (f.name ?? '').trim()
  if (!name) return 'Give the habit a name.'
  const goal = int(f.goal || '1')
  if (!(goal >= 1 && goal <= 9999)) return 'Set a goal between 1 and 9999.'
  const days = parseDays(f.days)
  if ((f.freq ?? 'days') === 'days' && !days.length) return 'Pick at least one day of the week.'
  const weekly = f.freq === 'weekly' ? int(f.weekly) : undefined
  if (weekly !== undefined && !(weekly >= 1 && weekly <= 6)) return 'Pick 1 to 6 days per week.'
  const interval = f.freq === 'interval' ? int(f.interval) : undefined
  if (interval !== undefined && !(interval >= 2 && interval <= 365))
    return 'Repeat every 2 to 365 days.'
  const start = isDay(f.start) ? f.start : today
  const target = f.target ? int(f.target) : 0
  if (!(target >= 0 && target <= 3650)) return 'Set goal days between 1 and 3650.'
  const reminder = f.reminder ? parseTime(f.reminder) : ''
  if (reminder === null) return 'Enter the reminder as HH:mm, like 08:30.'
  const times = [...new Set([reminder, ...(f.additionalTimes ?? '').split(',')].filter(Boolean))].sort()
  if (times.some((t) => parseTime(t) !== t)) return 'Enter the reminder as HH:mm, like 08:30.'
  const quote = (f.quote ?? '').trim()
  return {
    id,
    name,
    icon: f.icon || '🎯',
    color: f.color || '#7bc4fa',
    goal,
    unit: (f.unit ?? '').trim() || 'Count',
    section: allowed.includes(f.section ?? '') ? f.section! : 'Others',
    start,
    days: f.freq === 'days' || !f.freq ? days : everyDay,
    logs: existing?.logs ?? {},
    ...(existing?.notes ? { notes: existing.notes } : {}),
    ...(existing?.skips ? { skips: existing.skips } : {}),
    ...(existing?.archived ? { archived: true } : {}),
    ...(quote ? { quote } : {}),
    ...(target ? { end: shift(start, target - 1) } : {}),
    ...(interval ? { interval } : {}),
    ...(weekly ? { weekly } : {}),
    ...(times.length ? { reminder: times[0] } : {}),
    ...(times.length && f.constant === '1' ? { constant: true } : {}),
    ...(f.logPrompt === '1' ? { logPrompt: true } : {}),
    ...(times.length > 1 ? { reminders: times } : {}),
  }
}
/** A fresh id that no habit in `list` uses. */
export function newHabitId(list: Habit[], now: number) {
  let id = 'habit-' + now
  for (let i = 2; list.some((h) => h.id === id); i++) id = 'habit-' + now + '-' + i
  return id
}
