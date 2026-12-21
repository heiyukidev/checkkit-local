import { differenceInCalendarDays, format, parseISO, addDays } from 'date-fns'
import { anchorOf, nextAfter } from './recurrence'
export type Day = string
export const day = (t: number | Date) => format(t, 'yyyy-MM-dd')
export type Tab = 'tasks' | 'calendar' | 'focus' | 'habits' | 'settings' | 'matrix' | 'countdown'
export type List = {
  id: string
  name: string
  icon: string
  color: string
  sections: string[]
  folder?: string
  archived?: boolean
}
export type Task = {
  id: string
  title: string
  notes: string
  list: string
  section: string
  date: Day | null
  time: string | null
  priority: 0 | 1 | 2 | 3
  tags: string[]
  completed: number | null
  skipped?: boolean
  created: number
  successorOf?: string
  repeat: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'weekdays'
  /** Repeat every this many days, weeks, months or years; absent means 1. */
  interval?: number
  /** The day a repeating series started, when a later task's date was clamped (Jan 31 → Feb 28 → Mar 31). */
  anchor?: Day
  snooze?: { original: number; until: number }
  reminder: number | null
  checks: { id: string; title: string; done: boolean }[]
  pinned?: boolean
  deleted?: number
  parent?: string
  kind?: 'task' | 'note'
  endDate?: Day
  endTime?: string
  attachments?: string[]
}
/** A new id that no task has yet: `blankTask` uses the clock alone, which repeats within a tick. */
export function uid(taken: readonly { id: string }[], now: number | string) {
  const ids = new Set(taken.map((t) => t.id))
  let id = String(now),
    n = 1
  while (ids.has(id)) id = `${now}-${n++}`
  return id
}
export function blankTask(now: number, list = 'inbox', date: Day | null = null): Task {
  return {
    id: String(now),
    title: '',
    notes: '',
    list,
    section: '',
    date,
    time: null,
    priority: 0,
    tags: [],
    completed: null,
    created: now,
    repeat: 'none',
    reminder: null,
    checks: [],
  }
}
export function toggleTask(tasks: Task[], task: Task, now: number, skip = false) {
  const changed = tasks.map((t) =>
    t.id === task.id
      ? {
          ...task,
          completed: task.completed ? null : now,
          skipped: (!task.completed && skip) || undefined,
        }
      : t,
  )
  if (
    !task.completed &&
    task.date &&
    task.repeat !== 'none' &&
    !tasks.some((t) => t.successorOf === task.id && !t.deleted)
  ) {
    const base = parseISO(task.date)
    const next = nextAfter(task, task.date)!
    return [
      {
        ...task,
        id: uid(tasks, 'next-' + now),
        successorOf: task.id,
        snooze: undefined,
        created: now,
        date: next,
        anchor: anchorOf({ ...task, date: task.date }),
        endDate: task.endDate
          ? day(addDays(parseISO(next), differenceInCalendarDays(parseISO(task.endDate), base)))
          : undefined,
        checks: task.checks.map((c) => ({ ...c, done: false })),
      },
      ...changed,
    ]
  }
  return changed
}
export type Habit = {
  id: string
  name: string
  icon: string
  color: string
  goal: number
  unit: string
  section: string
  start: Day
  days: number[]
  logs: Record<Day, number>
  reminder?: string
  reminders?: string[]
  constant?: boolean
  logPrompt?: boolean
  archived?: boolean
  notes?: Record<Day, string>
  /** Days the owner skipped: not due, so they keep streaks and send no reminder. Logs stay. */
  skips?: Day[]
  quote?: string
  end?: Day
  interval?: number
  weekly?: number
}
export type Timer = {
  mode: 'pomo' | 'stopwatch'
  duration: number
  started: number | null
  elapsed: number
  label: string
  history: { start: number; seconds: number; label: string }[]
  rest?: boolean
  breakMinutes?: number
}
export type Countdown = {
  id: string
  name: string
  date: Day
  icon: string
  color: string
  yearly: boolean
}
export const listVisibilityOptions = ['Show if not empty', 'Show', 'Hide'] as const
export type SpeechFailure = 'E_PERMISSION' | 'E_UNAVAILABLE' | 'E_CANCELLED' | 'E_SPEECH'
export type Prefs = {
  listVisibility?: Record<string, (typeof listVisibilityOptions)[number]>
  theme: 'dark' | 'light' | 'system'
  accent: string
  tabs: Tab[]
  weekStart: 0 | 1 | 6
  showCompleted: boolean
  showHabit: boolean
  time24: boolean
  timeWheels?: boolean
  name: string
  [key: string]: unknown
}
export type Data = {
  version: 1
  onboarded: boolean
  tasks: Task[]
  lists: List[]
  tags: string[]
  filters?: import('./organize').Filter[]
  habits: Habit[]
  timer: Timer
  countdowns: Countdown[]
  prefs: Prefs
}
export function tasksInOpenLists({ lists, tasks }: Data) {
  const archived = new Set(lists.filter((list) => list.archived).map((list) => list.id))
  return archived.size ? tasks.filter((task) => !archived.has(task.list)) : tasks
}
export type ReminderResponse = { id: string; when: number; action: string; received: number }
export type Model = {
  pendingShortcut?: import('./shortcuts').Shortcut
  speech?: { status: 'listening' } | { status: 'error'; message: string }
  updates?: { enabled: boolean; version: string }
  pendingReminders?: ReminderResponse[]
  /** What the OS currently allows, reported by the host. `exact` is absent where exact alarms don't apply (iOS). */
  reminderAccess?: { notifications: boolean; canAskAgain?: boolean; exact?: boolean }
  data: Data
  now: number
  dark: boolean
  tab: Tab
  list: string
  date: Day
  drawer: boolean
  editor: Task | null
  quick: boolean
  panel: string
  fields: Record<string, string>
  collapsed: string[]
  error: string
  recovery?: boolean
  busy?: string
  undo?: { tasks: Task[]; expires: number }
  width: number
  height: number
}
export type Patch = Partial<Model> & {
  shortcut?: import('./shortcuts').Shortcut
  speechResult?: { transcript: string } | { code: SpeechFailure }
  reminder?: ReminderResponse
  save?: Partial<Data>
  file?: string
  fieldsPatch?: Record<string, string>
  action?:
    | 'toggleUpdates'
    | 'export'
    | 'flush'
    | 'import'
    | 'raw'
    | 'erase'
    | 'back'
    | 'tick'
    | 'notify'
    | 'reminder'
    | 'attach'
    | 'preview'
    | 'prune'
    | 'notificationSettings'
    | 'exactAlarms'
    | 'testReminder'
}
export type Msg = { _tag: 'Change'; patch: Patch }
export const change = (patch: Patch): Msg => ({ _tag: 'Change', patch })
