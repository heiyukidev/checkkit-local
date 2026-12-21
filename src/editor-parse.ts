import {
  addDays,
  addHours,
  addMinutes,
  addMonths,
  addWeeks,
  addYears,
  format,
  startOfDay,
} from 'date-fns'
import { day, type Day, type List, type Task } from './model'

/** What smart recognition found in a quick-add title. `null` means the title said nothing about it. */
export type Parsed = {
  title: string
  date: Day | null
  time: string | null
  endTime: string | null
  priority: Task['priority'] | null
  tags: string[]
  list: string | null
  repeat: Task['repeat'] | null
  /** Repeat every this many days, weeks, months or years ("every 3 days"); null for every one. */
  interval: number | null
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const END = '(?=$|[\\s,.;!?])'
const AT = '(?:(?:at|@)\\s*)?'
const ON = '(?:(?:on|by|due)\\s+)?'
const FULL_DAY = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday)'
const SHORT_DAY = '(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)'
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const MERIDIEM = '(am|pm|a\\.m\\.|p\\.m\\.)'
const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}
const UNITS = { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' } as const
const COUNT = '(\\d{1,3}|other|two|three|four|five|six|seven|eight|nine|ten)'
const countOf = (word: string) =>
  word.toLowerCase() === 'other' ? 2 : (NUMBERS[word.toLowerCase()] ?? Number(word))
const EVERY = /^(?:daily|weekly|monthly|yearly)$/

/** A typed repeat: "every 3 days", "2 weeks", "every other month", "monthly" or "weekdays". */
export function parseRepeat(
  input: string,
): { repeat: Exclude<Task['repeat'], 'none'>; interval: number } | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, ' ')
  if (EVERY.test(s)) return { repeat: s as 'daily', interval: 1 }
  if (/^(?:every )?weekdays?$/.test(s)) return { repeat: 'weekdays', interval: 1 }
  const r = new RegExp(`^(?:every )?(?:${COUNT} )?(day|week|month|year)s?$`).exec(s)
  const n = r?.[1] ? countOf(r[1]) : 1
  return r && n >= 1 ? { repeat: UNITS[r[2] as keyof typeof UNITS], interval: n } : null
}
const PARTS = { morning: '09:00', afternoon: '13:00', evening: '17:00', night: '20:00' } as const
/** `!1` is the first entry of TickTick's priority menu, High, which the model stores as 3. */
const PRIORITIES: Record<string, Task['priority']> = {
  '1': 3,
  '2': 2,
  '3': 1,
  '0': 0,
  high: 3,
  h: 3,
  medium: 2,
  med: 2,
  m: 2,
  low: 1,
  l: 1,
  none: 0,
  no: 0,
  '!!!': 3,
  '!!': 2,
  '!': 1,
}

const pad = (n: number) => String(n).padStart(2, '0')
export const hhmm = (h: number, m: number) => `${pad(h)}:${pad(m)}`
const weekdayIndex = (name: string) =>
  WEEKDAYS.findIndex((d) => d.startsWith(name.toLowerCase().slice(0, 3)))
const monthIndex = (name: string) =>
  ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
    name.toLowerCase().slice(0, 3),
  )

/** A clock reading as `HH:mm`, or null for an impossible one. Without am or pm the hour is 24-hour. */
function clock(hour: number, minute: number, meridiem?: string): string | null {
  if (minute > 59) return null
  const m = meridiem?.toLowerCase().replace(/\./g, '')
  if (m) {
    if (hour < 1 || hour > 12) return null
    return hhmm((hour % 12) + (m === 'pm' ? 12 : 0), minute)
  }
  return hour > 23 ? null : hhmm(hour, minute)
}
const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}
const flip = (m: string) => (m.toLowerCase().startsWith('a') ? 'pm' : 'am')

/** "at 9" is 9:00 and "at 5" is 17:00: one to seven o'clock without am or pm reads as the afternoon. */
const bareHour = (hour: number) => (hour >= 1 && hour <= 7 ? hour + 12 : hour)

/** A typed time such as `9`, `9:30`, `9.30pm`, `21:00` or `noon`, as `HH:mm`. */
export function parseTime(text: string): string | null {
  const s = text.trim().toLowerCase()
  if (s === 'noon' || s === 'midday') return '12:00'
  if (s === 'midnight') return '00:00'
  const r = /^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/.exec(s)
  return r ? clock(Number(r[1]), Number(r[2] ?? 0), r[3]) : null
}

/** The date `minAhead` to `minAhead+6` days from `from` that falls on `weekday` (0 is Sunday). */
function upcoming(from: Date, weekday: number, minAhead: number) {
  let ahead = (weekday - from.getDay() + 7) % 7
  if (ahead < minAhead) ahead += 7
  return addDays(from, ahead)
}

/** A month and day; without a year, the next one that hasn't passed. */
function monthDay(month: number, date: number, year: string | undefined, today: Date): Date | null {
  const y = year ? Number(year) : today.getFullYear()
  const at = (y: number) => {
    const d = new Date(y, month, date)
    return d.getMonth() === month && d.getDate() === date ? d : null
  }
  const d = at(y)
  return !year && (!d || d < today) ? (at(y + 1) ?? at(y + 4)) : d
}

/**
 * Smart recognition for the quick-add title, TickTick style: dates ("tomorrow", "next friday",
 * "dec 25", "in 3 days"), times ("at 9am", "21:00", "9-10am", "tonight"), repeats ("every monday"),
 * priority ("!1" or "!high"), tags ("#health") and lists ("^Work", existing lists only).
 * Recognised words leave the title. `now` is the clock: nothing here reads the system time.
 */
export function parse(
  text: string,
  now: number,
  lists: readonly Pick<List, 'id' | 'name'>[] = [],
): Parsed {
  const out: Parsed = {
    title: '',
    date: null,
    time: null,
    endTime: null,
    priority: null,
    tags: [],
    list: null,
    repeat: null,
    interval: null,
  }
  const today = startOfDay(now)
  const found: { date: Date | null; tonight: boolean } = { date: null, tonight: false }
  let rest = ` ${text} `
  /** Finds `pattern` after a space and removes it when `use` accepts the match. Groups start at 2. */
  function take(pattern: string, use: (r: RegExpExecArray) => unknown) {
    const r = new RegExp(`(\\s)${pattern}${END}`, 'i').exec(rest)
    if (!r || !use(r)) return false
    rest = rest.slice(0, r.index) + ' ' + rest.slice(r.index + r[0].length)
    return true
  }
  const setTime = (time: string | null) => {
    if (!time || out.time) return false
    out.time = time
    return true
  }

  // Tags: every #word. A number alone is not a tag ("issue #12").
  rest = rest.replace(/(\s)#([^\s#!^,;:?()]+)(?=$|[\s,.;!?])/g, (all, _space: string, raw: string) => {
    const tag = raw.replace(/\.+$/, '')
    if (!tag || /^\d+$/.test(tag)) return all
    if (!out.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) out.tags.push(tag)
    return ' '
  })

  // List: ^name, matched against existing lists, longest name first. Parsing never creates a list.
  for (const list of [...lists].sort((a, b) => b.name.length - a.name.length)) {
    const name = list.name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (name && take(`\\^${name}`, () => (out.list = list.id))) break
  }

  take('!(high|medium|med|low|none|no|h|m|l|[0-3])', (r) => {
    out.priority = PRIORITIES[r[2].toLowerCase()]
    return true
  }) ||
    take('(!{1,3})', (r) => {
      out.priority = PRIORITIES[r[2]]
      return true
    })

  // Repeat: only "every …", so a title such as "Weekly report" stays as typed.
  take(`every\\s+${COUNT}\\s+(day|week|month|year)s?`, (r) => {
    const n = countOf(r[2])
    if (n < 1) return false
    out.repeat = UNITS[r[3].toLowerCase() as keyof typeof UNITS]
    out.interval = n > 1 ? n : null
    return true
  }) ||
    take(
      `every\\s+(day|weekday|week|month|year|${FULL_DAY.slice(1, -1)}|${SHORT_DAY.slice(1, -1)})`,
      (r) => {
        const unit = r[2].toLowerCase()
        if (unit === 'day') out.repeat = 'daily'
        else if (unit === 'weekday') {
          out.repeat = 'weekdays'
          let d = today
          while ([0, 6].includes(d.getDay())) d = addDays(d, 1)
          found.date = d
        } else if (unit === 'week') out.repeat = 'weekly'
        else if (unit === 'month') out.repeat = 'monthly'
        else if (unit === 'year') out.repeat = 'yearly'
        else {
          out.repeat = 'weekly'
          found.date = upcoming(today, weekdayIndex(unit), 0)
        }
        return true
      },
    )

  // "in 2 hours" sets a date and a time, "in 3 days" a date.
  take(
    'in\\s+(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(minute|min|hour|hr|day|week|month|year)s?',
    (r) => {
      const n = NUMBERS[r[2].toLowerCase()] ?? Number(r[2])
      const unit = r[3].toLowerCase()
      if (['minute', 'min', 'hour', 'hr'].includes(unit)) {
        const at = unit.startsWith('h') ? addHours(now, n) : addMinutes(now, n)
        found.date = startOfDay(at)
        out.time = format(at, 'HH:mm')
        return true
      }
      found.date = ({ day: addDays, week: addWeeks, month: addMonths, year: addYears } as const)[
        unit as 'day'
      ](today, n)
      return true
    },
  )

  const dateRules: [string, (r: RegExpExecArray) => Date | null][] = [
    ['(?:the\\s+)?day\\s+after\\s+(?:tomorrow|tmrw?)', () => addDays(today, 2)],
    [
      `${ON}(today|tonight)`,
      (r) => {
        found.tonight = r[2].toLowerCase() === 'tonight'
        return today
      },
    ],
    [`${ON}(tomorrow|tmrw?|tmw)`, () => addDays(today, 1)],
    ['next\\s+week', () => upcoming(today, 1, 1)],
    ['next\\s+month', () => addMonths(today, 1)],
    ['next\\s+year', () => addYears(today, 1)],
    [
      `(?:(?:on|by|due)\\s+)?(this|next)\\s+${FULL_DAY}`,
      (r) => upcoming(today, weekdayIndex(r[3]), r[2].toLowerCase() === 'this' ? 0 : 1),
    ],
    [
      `(on|by|due|this|next)\\s+${SHORT_DAY}`,
      (r) => upcoming(today, weekdayIndex(r[3]), r[2].toLowerCase() === 'this' ? 0 : 1),
    ],
    [`${ON}${FULL_DAY}`, (r) => upcoming(today, weekdayIndex(r[2]), 1)],
    [
      `${ON}${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`,
      (r) => monthDay(monthIndex(r[2]), Number(r[3]), r[4], today),
    ],
    [
      `${ON}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4}))?`,
      (r) => monthDay(monthIndex(r[3]), Number(r[2]), r[4], today),
    ],
    [`${ON}(\\d{4})-(\\d{2})-(\\d{2})`, (r) => monthDay(Number(r[3]) - 1, Number(r[4]), r[2], today)],
  ]
  if (!found.date)
    for (const [pattern, read] of dateRules) {
      if (
        take(pattern, (r) => {
          const d = read(r)
          if (d) found.date = d
          return d
        })
      )
        break
    }

  // A range needs am, pm or a colon, so "chapters 2-3" stays in the title.
  take(
    `(?:from\\s+|${AT})(\\d{1,2})(?::(\\d{2}))?\\s*${MERIDIEM}?\\s*(?:-|–|to|until)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*${MERIDIEM}?`,
    (r) => {
      const [h1, m1, a1, h2, m2, a2] = [
        Number(r[2]),
        Number(r[3] ?? 0),
        r[4],
        Number(r[5]),
        Number(r[6] ?? 0),
        r[7],
      ]
      if (out.time || !(a1 || a2 || r[3] || r[6])) return false
      let start = clock(h1, m1, a1 ?? a2),
        end = clock(h2, m2, a2 ?? a1)
      // "11-1pm" is 11am to 1pm: a start borrowed from the end flips when it would come after the end.
      if (start && end && !a1 && a2 && minutesOf(start) > minutesOf(end))
        start = clock(h1, m1, flip(a2))
      if (start && end && a1 && !a2 && minutesOf(end) <= minutesOf(start)) end = clock(h2, m2, flip(a1))
      if (!start || !end) return false
      out.time = start
      out.endTime = end
      return true
    },
  ) ||
    take(`${AT}(\\d{1,2})(?:[:.](\\d{2}))?\\s*${MERIDIEM}`, (r) =>
      setTime(clock(Number(r[2]), Number(r[3] ?? 0), r[4])),
    ) ||
    take(`${AT}([01]?\\d|2[0-3]):([0-5]\\d)`, (r) => setTime(hhmm(Number(r[2]), Number(r[3])))) ||
    take(
      '(?:at|@)\\s*(\\d{1,2})',
      (r) => Number(r[2]) <= 23 && setTime(hhmm(bareHour(Number(r[2])), 0)),
    ) ||
    take('(?:at\\s+)?(noon|midday)', () => setTime('12:00')) ||
    take('(in\\s+the|this)\\s+(morning|afternoon|evening|night)', (r) => {
      if (r[2].toLowerCase() === 'this' && !found.date) found.date = today
      return setTime(PARTS[r[3].toLowerCase() as keyof typeof PARTS])
    }) ||
    (found.date !== null &&
      take('(?:at\\s+)?(morning|afternoon|evening|night)', (r) =>
        setTime(PARTS[r[2].toLowerCase() as keyof typeof PARTS]),
      ))
  if (found.tonight && !out.time) out.time = PARTS.night

  // A time alone means its next occurrence: today if it's still ahead, otherwise tomorrow.
  if (out.time && !found.date) {
    const [h, m] = out.time.split(':').map(Number)
    found.date =
      new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m).getTime() > now
        ? today
        : addDays(today, 1)
  }
  if (out.repeat && !found.date) found.date = today
  out.date = found.date ? day(found.date) : null
  out.title = rest.replace(/\s+/g, ' ').trim()
  return out
}
