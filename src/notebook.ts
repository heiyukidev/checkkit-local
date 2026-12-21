import { Schema as S, Data as Tagged, Effect } from 'effect'
import { smart } from './listSettings'
import { listVisibilityOptions, type Data } from './model'
const text = S.String
const count = S.Number
const optional = S.optionalKey
const strings = S.Array(text)
const flag = S.Boolean
const calendarDay = S.declare<string>((input): input is string => {
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return false
  const instant = new Date(input + 'T00:00:00Z')
  return Number.isFinite(instant.getTime()) && instant.toISOString().startsWith(input)
})
const date = S.NullOr(calendarDay)
const clock = text.check(S.isPattern(/^([01]\d|2[0-3]):[0-5]\d$/))
const positive = S.Int.check(S.isGreaterThan(0))
const task = S.Struct({
  id: text,
  title: text,
  notes: text,
  list: text,
  section: text,
  date,
  time: S.NullOr(clock),
  priority: S.Literals([0, 1, 2, 3]),
  tags: strings,
  completed: S.NullOr(count),
  skipped: optional(flag),
  created: count,
  repeat: S.Literals(['none', 'daily', 'weekly', 'monthly', 'yearly', 'weekdays']),
  reminder: S.NullOr(count),
  snooze: optional(S.Struct({ original: count, until: count })),
  checks: S.Array(S.Struct({ id: text, title: text, done: flag })),
  attachments: optional(strings),
  endDate: optional(calendarDay),
  endTime: optional(clock),
  pinned: optional(flag),
  successorOf: optional(text),
  anchor: optional(calendarDay),
  interval: optional(positive),
  kind: optional(S.Literals(['task', 'note'])),
  parent: optional(text),
  deleted: optional(count),
})
const habit = S.Struct({
  id: text,
  name: text,
  icon: text,
  color: text,
  goal: count,
  unit: text,
  section: text,
  start: calendarDay,
  days: S.Array(count),
  logs: S.Record(text, count),
  notes: optional(S.Record(text, text)),
  skips: optional(S.Array(calendarDay)),
  reminder: optional(clock),
  reminders: optional(S.Array(clock)),
  constant: optional(flag),
  logPrompt: optional(flag),
  interval: optional(positive),
  weekly: optional(positive),
  end: optional(calendarDay),
  quote: optional(text),
  archived: optional(flag),
})
const list = S.Struct({
  id: text,
  name: text,
  icon: text,
  color: text,
  sections: strings,
  archived: optional(flag),
  folder: optional(text),
})
const filter = S.Struct({
  id: text,
  name: text,
  list: text,
  tag: text,
  query: text,
  priority: text,
  when: text,
})
const preferences = S.Struct({
  listVisibility: optional(S.Record(text, S.Literals(listVisibilityOptions))),
  theme: S.Literals(['light', 'dark', 'system']),
  accent: text,
  tabs: S.Array(
    S.Literals(['tasks', 'calendar', 'focus', 'habits', 'settings', 'matrix', 'countdown']),
  ),
  weekStart: S.Literals([0, 1, 6]),
  showCompleted: flag,
  showHabit: flag,
  reminders: optional(flag),
  sound: optional(flag),
  titles: optional(flag),
  habitSections: optional(strings),
  focusMinutes: optional(positive),
  focusSound: optional(S.Literals(['Off', 'White noise', 'Brown noise'])),
  time24: flag,
  timeWheels: optional(flag),
  name: text,
})
const timer = S.Struct({
  mode: S.Literals(['pomo', 'stopwatch']),
  duration: count,
  started: S.NullOr(count),
  elapsed: count,
  rest: optional(flag),
  breakMinutes: optional(positive),
  label: text,
  history: S.Array(S.Struct({ start: count, seconds: count, label: text })),
})
const countdown = S.Struct({
  id: text,
  name: text,
  date: calendarDay,
  icon: text,
  color: text,
  yearly: flag,
})
const valid = S.is(
  S.Struct({
    version: S.Literal(1),
    onboarded: flag,
    tasks: S.Array(task),
    lists: S.Array(list),
    tags: strings,
    habits: S.Array(habit),
    timer,
    countdowns: S.Array(countdown),
    prefs: preferences,
    filters: optional(S.Array(filter)),
  }),
)
export class NotebookInvalid extends Tagged.TaggedError('NotebookInvalid') {}
const unique = (values: readonly string[]) => values.length === new Set(values).size
type Identified = readonly { readonly id: string }[]
export function hasUniqueIds(value: {
  tasks: Identified
  lists: Identified
  habits: Identified
  countdowns: Identified
  filters?: Identified
}) {
  return [value.tasks, value.lists, value.habits, value.countdowns, value.filters ?? []].every(
    (items) => unique(items.map((item) => item.id)),
  )
}
const savedNotebook = S.declare<Data>((value): value is Data => {
  if (!valid(value)) return false
  const tabs = value.prefs.tabs
  return tabs.includes('settings') && tabs.includes('tasks') && unique(tabs) && hasUniqueIds(value)
})
// Keep additional version-one preference keys intact across a save and reload.
const read = S.decodeUnknownEffect(S.fromJsonString(savedNotebook))
function migrateGlobalView(data: Data): Data {
  const { prefs } = data
  const { board, background, sort, group } = prefs
  if (prefs.listViews !== undefined || [board, background, sort, group].every((v) => v === undefined))
    return data
  const ids = [
    ...Object.keys(smart),
    ...data.lists.map((l) => l.id),
    ...(data.filters ?? []).map((f) => f.id),
    ...data.tags.map((tag) => '#' + tag),
    ...data.tasks.flatMap((t) => t.tags.map((tag) => '#' + tag)),
  ]
  const listViews = Object.fromEntries(ids.map((id) => [id, { board, background, sort, group }]))
  return { ...data, prefs: { ...prefs, listViews } }
}
export const loadNotebook = (raw: string) =>
  read(raw).pipe(
    Effect.map(migrateGlobalView),
    Effect.mapError(() => new NotebookInvalid()),
  )
export function decodeNotebook(raw: string): Data {
  const result = Effect.runSyncExit(loadNotebook(raw))
  if (result._tag === 'Failure') throw new NotebookInvalid()
  return result.value
}
