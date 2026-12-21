import { addDays, addMonths, format, parseISO } from 'date-fns'
import type { TextStyle, ViewStyle } from 'react-native'
import {
  blankTask,
  day,
  uid,
  toggleTask,
  type Day,
  type List,
  type Model,
  type Patch,
  type Task,
} from './model'
import type { Child, Node, UI } from './ui'
import { timePicker, clockFields } from './timePicker'
import { arrange, trashTask } from './organize'
import { dictationEnabled } from './dictation'
import { moveBranches, level, maxDepth, parents } from './hierarchy'
import { parse, parseRepeat } from './editor-parse'
import { anchorOf, intervalOf, lengthOf, moveTo, nextAfter, undated, withRepeat } from './recurrence'
import {
  ALL_DAY_REMINDER,
  chipLabel,
  clockOf,
  dateLabel,
  minutesOf,
  monthGrid,
  overdue,
  reminderChoices,
  reminderLabel,
  repeatLabel,
  timeLabel,
  weekdayHeads,
} from './editor-dates'

/** Keys the editor keeps in `Model.fields`. Dismissing the editor clears them all. */
export const F = {
  month: 'editor.month',
  tag: 'editor.tag',
  check: 'editor.check',
  sub: 'editor.sub',
  subOpen: 'editor.subOpen',
  ...clockFields,
  custom: 'editor.custom',
  from: 'editor.from',
  focus: 'editor.focus',
  confirm: 'editor.confirm',
  undo: 'editor.undo',
  end: 'editor.end',
  row: 'editor.row',
} as const
export const DISMISS: Patch = { editor: null, panel: '', fields: {} }
export const PRIORITIES = [
  { value: 3, label: 'High Priority', color: '#e03131' },
  { value: 2, label: 'Medium Priority', color: '#faa80c' },
  { value: 1, label: 'Low Priority', color: '#4772fa' },
  { value: 0, label: 'No Priority', color: '' },
] as const
type Panel =
  | 'date'
  | 'duration'
  | 'time'
  | 'reminder'
  | 'repeat'
  | 'priority'
  | 'tags'
  | 'list'
  | 'menu'
  | 'schedule'

/** Sizes read off the Samsung references (1080px at 450 dpi). */
const S = {
  quickTitle: 16,
  quickNotes: 14,
  quickChip: 13,
  icon: 21,
  toolbarButton: 39,
  listName: 18,
  dateLine: 16,
  checkbox: 17,
  detailTitle: 22,
  detailBody: 170,
  row: 48,
  cell: 40,
  panelTitle: 18,
  day: 44,
  dayCircle: 38,
  dayText: 15,
  settingRow: 50,
  popoverRow: 40,
  popoverWidth: 195,
}
/** Surfaces raised off the sheet: the date sheet's settings card and the priority popover. */
const raised = (x: Pick<UI, 'c'>) => (x.c.dark ? '#242424' : '#f3f3f3')
const popover = (x: Pick<UI, 'c'>) => (x.c.dark ? '#242424' : '#ffffff')

export const upsert = (tasks: readonly Task[], task: Task) =>
  tasks.some((t) => t.id === task.id)
    ? tasks.map((t) => (t.id === task.id ? task : t))
    : [task, ...tasks]
const union = (a: readonly string[], b: readonly string[]) => [
  ...a,
  ...b.filter((x) => !a.some((y) => y.toLowerCase() === x.toLowerCase())),
]
function without<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  const copy: Partial<T> = { ...value }
  for (const k of keys) delete copy[k]
  return copy as Omit<T, K>
}
/** Lists a task can move to: the unarchived ones, with Inbox first even when the data has none. */
export function movable(lists: readonly List[], accent: string): List[] {
  const open = lists.filter((l) => !l.archived)
  return open.some((l) => l.id === 'inbox')
    ? open
    : [{ id: 'inbox', name: 'Inbox', icon: '', color: accent, sections: [] }, ...open]
}

/** A date, keeping the task's span and length, or none, which drops the time, reminder and repeat that hang off it. */
export function withDate(t: Task, date: Day | null): Task {
  return date ? moveTo(t, date) : undated(t)
}
/** A time, or all day. Each kind of task keeps a reminder of its own kind, and a duration moves with its start. */
export function withTime(t: Task, time: string | null, now: number): Task {
  if (!time)
    return {
      ...(t.date ? moveTo(t, t.date, null) : without(t, 'endTime', 'endDate')),
      time: null,
      reminder: t.reminder === null ? null : ALL_DAY_REMINDER,
    }
  return { ...moveTo(t, t.date ?? day(now), time), reminder: t.time === null ? 0 : t.reminder }
}
/** A duration after the start time; one that runs past midnight ends the next day. */
export function withLength(t: Task, minutes: number | null): Task {
  if (minutes === null || !t.time || !t.date) return without(t, 'endTime', 'endDate')
  const end = minutesOf(t.time) + minutes
  return {
    ...t,
    endTime: clockOf(end),
    endDate: day(addDays(parseISO(t.date), Math.floor(end / 1440))),
  }
}
/** A reminder or repeat needs a date: today, when the task has none. */
const dated = (t: Task, now: number) => (t.date ? t : { ...t, date: day(now) })

/** The draft with what smart recognition finds in its title moved into its fields, and those words taken out. */
export function recognise(m: Model, t: Task): Task {
  const p = parse(t.title, m.now, movable(m.data.lists, m.data.prefs.accent))
  const list = p.list ?? t.list
  let task: Task = {
    ...t,
    title: p.title,
    list,
    section: list === t.list ? t.section : '',
    priority: p.priority ?? t.priority,
    tags: union(t.tags, p.tags),
  }
  if (p.repeat) task = withRepeat(task, p.repeat, p.interval ?? 1)
  if (p.date) task = withDate(task, p.date)
  if (p.time) task = withTime(task, p.time, m.now)
  if (p.endTime && task.time)
    task = withLength(task, (minutesOf(p.endTime) - minutesOf(task.time) + 1440) % 1440)
  if (task.repeat !== 'none' || task.reminder !== null) task = dated(task, m.now)
  return task
}

/** Adds the quick-add draft after smart recognition, and returns to the list. */
export function submitQuick(m: Model): Patch {
  const t = m.editor
  if (!t) return {}
  const recognised = recognise(m, t)
  if (!recognised.title) return {}
  const task: Task = { ...recognised, id: uid(m.data.tasks, m.now), created: m.now }
  return {
    ...DISMISS,
    quick: false,
    save: { tasks: [task, ...m.data.tasks], tags: union(m.data.tags, task.tags) },
  }
}
const clearFields = (all: boolean): Record<string, string> =>
  Object.fromEntries(
    Object.values(F)
      .filter((k) => all || (k !== F.month && k !== F.undo && k !== F.row))
      .map((k) => [k, '']),
  )

/** The date sheet's fields, kept when it opens so its X can put them back. */
const DATE_KEYS = [
  'date',
  'time',
  'reminder',
  'repeat',
  'endDate',
  'endTime',
  'interval',
  'anchor',
] as const
const snapshot = (t: Task) =>
  JSON.stringify(Object.fromEntries(DATE_KEYS.map((k) => [k, t[k] ?? null])))
function restore(t: Task, saved: string): Task {
  const s = JSON.parse(saved) as Pick<Task, 'date' | 'time' | 'reminder' | 'repeat'> & {
    endDate: Day | null
    endTime: string | null
    interval: number | null
    anchor: Day | null
  }
  const base: Task = {
    ...without(t, 'endDate', 'endTime', 'interval', 'anchor'),
    date: s.date,
    time: s.time,
    reminder: s.reminder,
    repeat: s.repeat,
  }
  // Each optional key comes back only if the task had it, so an all-day span survives Cancel too.
  if (s.endDate) base.endDate = s.endDate
  if (s.endTime) base.endTime = s.endTime
  if (s.interval) base.interval = s.interval
  if (s.anchor) base.anchor = s.anchor
  return base
}

/** Opens a picker straight from a task row, on the live task: closing it returns to the list, and Cancel puts back what it opened with. */
const fromRow = (t: Task, panel: 'schedule' | 'list'): Patch => ({
  editor: t,
  quick: false,
  panel: 'editor/' + panel,
  fields: { [F.undo]: snapshot(t), [F.row]: '1' },
})
/** A row's Date action and full left pull open the quick schedule chooser; its Pick Date leads on to the date sheet. */
export const scheduleFromRow = (t: Task) => fromRow(t, 'schedule')
export const moveFromRow = (t: Task) => fromRow(t, 'list')

/** The date shortcuts the date sheet and the schedule chooser share. */
function shortcutDays(now: number) {
  const today = day(now)
  const tomorrow = day(addDays(parseISO(today), 1))
  let monday = addDays(parseISO(today), 1)
  while (monday.getDay() !== 1) monday = addDays(monday, 1)
  return { today, tomorrow, nextMonday: day(monday) }
}
/**
 * The open repeating task moved on to its next date in place, as if this one were skipped, keeping the day the
 * series counts from. Null when it doesn't repeat, has no date, is done, or already has a live next task.
 */
export function skipRecurrence(tasks: readonly Task[], t: Task): Task | null {
  if (!t.date || t.repeat === 'none' || t.completed) return null
  if (tasks.some((s) => s.successorOf === t.id && !s.deleted)) return null
  const next = nextAfter(t, t.date)
  if (!next) return null
  return { ...moveTo(t, next), anchor: anchorOf({ ...t, date: t.date }), snooze: undefined }
}

type Ctx = UI & {
  t: Task
  time24: boolean
  f: (key: string) => string
  commit: (next: Task, extra?: Patch, tasks?: readonly Task[]) => Patch
  open: (panel: Panel) => Patch
  back: Patch
  close: Patch
  lists: List[]
  tap: (id: string, label: string, patch: Patch, style?: ViewStyle, ...kids: Child[]) => Node
}

/** The task editor: the quick-add sheet when `m.quick`, else the detail sheet, with its pickers on `editor/…` panels. */
export function editor(u: UI): Node {
  const { m } = u
  const t = m.editor
  if (!t) return u.box({ display: 'none' })
  const current = m.panel.startsWith('editor/') ? (m.panel.slice(7) as Panel) : ''
  const from = m.fields[F.from] ?? ''
  const x: Ctx = {
    ...u,
    t,
    time24: m.data.prefs.time24,
    f: (key) => m.fields[key] ?? '',
    commit: (next, extra = {}, tasks = m.data.tasks) =>
      m.quick
        ? { editor: next, ...extra }
        : { editor: next, ...extra, save: { tasks: upsert(tasks, next), ...extra.save } },
    // Opening a picker from quick add first folds the recognised words into the draft, so a pick by hand wins.
    open: (panel) => {
      const folded = m.quick && !current ? recognise(m, t) : t
      return {
        ...(folded === t ? {} : { editor: folded }),
        panel: 'editor/' + panel,
        fieldsPatch: {
          [F.from]: current,
          ...(!current && (panel === 'date' || panel === 'duration')
            ? { [F.undo]: snapshot(folded) }
            : {}),
        },
      }
    },
    back: from
      ? { panel: 'editor/' + from, fieldsPatch: { ...clearFields(false), [F.from]: '' } }
      : m.fields[F.row]
        ? DISMISS
        : { panel: '', fieldsPatch: clearFields(true) },
    close: { panel: '', fieldsPatch: clearFields(true) },
    lists: movable(m.data.lists, m.data.prefs.accent),
    tap: (id, label, patch, style = {}, ...kids) =>
      u.el(
        'press',
        { accessibilityRole: 'button', accessibilityLabel: label, testID: id, key: id, style },
        { press: patch },
        kids,
      ),
  }
  if (current === 'priority')
    return m.quick
      ? quickSheet(x, true)
      : u.sheet(x.back, detail(x), priorityMenu(x, { position: 'absolute', top: 58, right: 10 }))
  if (current === 'time') {
    const end = x.f(F.end) === '1' && t.time !== null
    const confirm = (time: string | null): Patch => {
      const updated = end
        ? withLength(
            t,
            time && t.time ? (minutesOf(time) - minutesOf(t.time) + 1440) % 1440 || null : null,
          )
        : withTime(t, time, m.now)
      return x.commit(updated, x.back)
    }
    const initialTime =
      end && t.time ? (t.endTime ?? clockOf(minutesOf(t.time) + 60)) : (t.time ?? '09:00')
    const overlay = timePicker(x, end, initialTime, x.back, confirm)
    const below = from === 'duration' ? PANELS.duration(x) : PANELS.date(x)
    return u.layeredSheet(
      x.back,
      overlay,
      u.el(
        'view',
        {
          pointerEvents: 'none',
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
        },
        {},
        below,
      ),
    )
  }
  if (current === 'schedule') return scheduleChooser(x)
  const panel = current && PANELS[current]
  if (panel && ['date', 'repeat', 'reminder'].includes(current)) {
    const [head, ...body] = panel(x)
    const actions = current === 'date' ? null : body.pop()
    return u.sheet(
      x.back,
      head,
      u.el(
        'scroll',
        {
          keyboardShouldPersistTaps: 'handled',
          style: { flexShrink: 1, flexGrow: 0 },
          showsVerticalScrollIndicator: false,
        },
        {},
        body,
      ),
      actions,
    )
  }
  if (panel) return u.sheet(x.back, panel(x))
  return m.quick ? quickSheet(x, false) : u.sheet(DISMISS, detail(x))
}

const flagColor = (x: Ctx, priority: number) =>
  PRIORITIES.find((p) => p.value === priority)?.color || x.c.sub
const spacer = (x: Ctx) => x.box({ flex: 1 })

function quick(x: Ctx): Child[] {
  const { t, m, c } = x
  // The toolbar previews what adding would save; a picker folds it into the draft when it opens.
  const shown = recognise(m, t)
  const tags = shown.tags
  const list = x.lists.find((l) => l.id === shown.list)
  // The list shows once it differs from the one on screen; a smart view such as Today adds to Inbox without saying so.
  const moved =
    shown.list !== m.list && (x.lists.some((l) => l.id === m.list) || shown.list !== 'inbox')
  const send = submitQuick(m)
  const ready = shown.title.length > 0
  const tool = (name: string, label: string, patch: Patch, color: string) =>
    x.press(
      label,
      patch,
      { width: S.toolbarButton, height: 44, alignItems: 'center', justifyContent: 'center' },
      x.icon(name, S.icon, color),
    )
  // A pull down dismisses a blank draft and its keyboard, as on the reference; typed text stays, and an open priority
  // popover keeps its own back. The wrapper reaches into the sheet's padding so a pull from its top edge counts, and
  // stays mounted so the title keeps focus.
  const blank = !t.title.trim() && !t.notes.trim() && !m.panel.startsWith('editor/')
  return [
    x.el(
      'view',
      {
        key: 'quick-pull',
        testID: 'Quick entry',
        style: { marginTop: -16, paddingTop: 16, marginHorizontal: -16, paddingHorizontal: 16 },
      },
      { swipeDown: blank ? DISMISS : undefined },
      x.input(
        t.title,
        'What would you like to do?',
        (v) => ({ editor: { ...t, title: v } }),
        { fontSize: S.quickTitle, minHeight: 26, marginTop: -2 },
        { autoFocus: true, returnKeyType: 'done', submitBehavior: 'submit' },
        { submit: send },
      ),
      x.input(
        t.notes,
        'Description',
        (v) => ({ editor: { ...t, notes: v } }),
        { fontSize: S.quickNotes, minHeight: 22, maxHeight: 120, marginTop: 4, color: c.sub },
        { multiline: true },
      ),
      dictationEnabled &&
        m.speech &&
        x.text(
          m.speech.status === 'listening' ? 'Listening on this device…' : m.speech.message,
          14,
          m.speech.status === 'listening' ? c.blue : c.sub,
          { marginTop: 6 },
          { accessibilityLiveRegion: 'polite' },
        ),
      tags.length > 0 && tagChips(x, tags),
      x.row(
        { height: 44, marginTop: 18, marginBottom: -25, marginRight: -5, marginLeft: -8 },
        x.press(
          'Date',
          x.open('date'),
          {
            flexDirection: 'row',
            alignItems: 'center',
            height: 44,
            flexShrink: 1,
            paddingLeft: 8,
            paddingRight: 4,
          },
          x.icon('CalendarDays', S.icon, shown.date ? (overdue(shown, m.now) ? c.red : c.blue) : c.sub),
          shown.date &&
            x.text(
              chipLabel(shown, m.now, x.time24),
              S.quickChip,
              overdue(shown, m.now) ? c.red : c.blue,
              { marginLeft: 8, flexShrink: 1 },
              { numberOfLines: 1 },
            ),
        ),
        tool('Flag', 'Priority', x.open('priority'), flagColor(x, shown.priority)),
        tool('Tag', 'Tags', x.open('tags'), tags.length ? c.blue : c.sub),
        x.press(
          'List',
          x.open('list'),
          {
            flexDirection: 'row',
            alignItems: 'center',
            height: 44,
            minWidth: S.toolbarButton,
            flexShrink: 1,
            justifyContent: 'center',
          },
          x.icon('FolderInput', S.icon, moved ? c.blue : c.sub),
          moved &&
            list &&
            x.text(
              list.name,
              S.quickNotes,
              c.blue,
              { marginLeft: 6, maxWidth: 96, flexShrink: 1 },
              { numberOfLines: 1 },
            ),
        ),
        tool('Ellipsis', 'More', x.open('menu'), c.sub),
        spacer(x),
        dictationEnabled && !t.title
          ? m.speech?.status === 'listening'
            ? tool('Square', 'Cancel dictation', { speech: undefined }, c.red)
            : tool('Mic', 'Dictate task', { speech: { status: 'listening' } }, c.sub)
          : x.el(
              'press',
              {
                accessibilityRole: 'button',
                accessibilityLabel: 'Add task',
                accessibilityState: { disabled: !ready },
                testID: 'Add task',
                disabled: !ready,
                style: {
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: ready ? c.blue : c.line,
                  opacity: ready ? 1 : 0.6,
                },
              },
              { press: send },
              x.icon('ArrowUp', 20, ready ? 'white' : c.muted),
            ),
      ),
    ),
  ]
}

function tagChips(x: Ctx, tags: readonly string[]) {
  return x.el(
    'view',
    { style: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 } },
    {},
    tags.map((tag) =>
      x.tap(
        `Tag chip ${tag}`,
        `Tag ${tag}`,
        x.open('tags'),
        {
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 12,
          backgroundColor: x.c.blue + '26',
        },
        x.text('#' + tag, 13, x.c.blue),
      ),
    ),
  )
}

function checkbox(x: Ctx, id: string, task: Task, patch: Patch, size = S.checkbox) {
  const color = task.completed ? x.c.muted : flagColor(x, task.priority)
  return x.tap(
    id,
    task.completed ? `Mark ${task.title || 'task'} not done` : `Complete ${task.title || 'task'}`,
    patch,
    {
      width: size + 18,
      height: size + 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: -9,
    },
    x.box(
      {
        width: size,
        height: size,
        borderRadius: 4,
        borderWidth: 2,
        borderColor: color,
        backgroundColor: task.completed ? color : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      },
      task.completed !== null &&
        x.icon(task.skipped ? 'X' : 'Check', size - 5, x.c.card, { strokeWidth: 3 }),
    ),
  )
}

function detail(x: Ctx): Child[] {
  const { t, m, c } = x
  const list = x.lists.find((l) => l.id === t.list) ?? x.lists[0]
  // Only links that lead to a root, so a task on a parent cycle never lists itself as its own subtask.
  const up = parents(upsert(m.data.tasks, t))
  const parent = up.has(t.id)
    ? m.data.tasks.find((p) => p.id === up.get(t.id) && p.list === t.list && !p.deleted)
    : undefined
  const subtasks = m.data.tasks.filter((s) => up.get(s.id) === t.id && s.list === t.list && !s.deleted)
  const late = overdue(t, m.now)
  const toggled = toggleTask(upsert(m.data.tasks, t), t, m.now)
  const done = toggled.find((s) => s.id === t.id) ?? t
  const subOpen = x.f(F.subOpen) === '1' || subtasks.length > 0
  const covered = m.panel.startsWith('editor/')
  const move = x.open('list')
  return [
    x.el(
      'view',
      { key: 'detail-head', testID: 'Task header' },
      // Pulling the header down closes the sheet as Back does; edits are already saved. Dragging it left into the
      // list selector opens Move as tapping it does. A picker on top keeps its own gestures.
      { swipeDown: covered ? undefined : DISMISS, swipeLeft: covered ? undefined : move },
      x.row(
        { height: 32, paddingLeft: 8 },
        x.press(
          'List',
          move,
          { flexDirection: 'row', alignItems: 'center', height: 32, flexShrink: 1 },
          list.icon
            ? x.text(list.icon, S.listName, c.text, { marginRight: 6 })
            : x.icon('Inbox', S.listName, c.text, { style: { marginRight: 6 } }),
          x.text(
            list.name,
            S.listName,
            c.text,
            { fontWeight: '700', flexShrink: 1 },
            { numberOfLines: 1 },
          ),
          x.icon('ChevronsUpDown', 16, c.sub, { style: { marginLeft: 4 } }),
        ),
        spacer(x),
        !!t.deleted && x.text('In Trash', 14, c.red, { marginRight: 8 }),
        t.pinned &&
          x.press(
            'Unpin',
            x.commit({ ...t, pinned: false }),
            { width: 36, height: 32, alignItems: 'center', justifyContent: 'center' },
            x.icon('Pin', 20, c.blue),
          ),
        x.press(
          'Priority',
          x.open('priority'),
          { width: 40, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: 16 },
          x.icon('Flag', S.icon + 1, t.priority ? flagColor(x, t.priority) : c.text),
        ),
        x.press(
          'More',
          x.open('menu'),
          { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginRight: -2 },
          x.icon('EllipsisVertical', S.icon, c.text),
        ),
      ),
    ),
    parent &&
      x.press(
        'Parent task',
        { editor: parent, quick: false, fieldsPatch: clearFields(true) },
        { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, marginTop: 6 },
        x.icon('ChevronLeft', 16, c.sub),
        x.text(parent.title || 'Untitled', 14, c.sub, { marginLeft: 2 }, { numberOfLines: 1 }),
      ),
    x.row(
      { height: 32, marginTop: 10, paddingLeft: 8 },
      t.kind !== 'note' && checkbox(x, 'Complete', t, { editor: done, save: { tasks: toggled } }),
      x.press(
        'Date',
        x.open('date'),
        {
          flexDirection: 'row',
          alignItems: 'center',
          height: 32,
          marginLeft: t.kind === 'note' ? 0 : 6,
          flexShrink: 1,
        },
        t.date
          ? x.text(
              dateLabel(t, m.now, x.time24),
              S.dateLine,
              late ? c.red : c.blue,
              {},
              { numberOfLines: 1 },
            )
          : x.text('Date & Reminder', S.dateLine, c.muted),
        t.reminder !== null &&
          x.icon('AlarmClock', 17, late ? c.red : c.blue, { style: { marginLeft: 6 } }),
        t.repeat !== 'none' &&
          x.icon('Repeat', 17, late ? c.red : c.blue, { style: { marginLeft: 6 } }),
      ),
    ),
    x.box(
      { minHeight: S.detailBody, marginTop: 14, flexShrink: 1 },
      x.el(
        'scroll',
        { style: { flexGrow: 0 }, keyboardShouldPersistTaps: 'handled' },
        {},
        x.input(
          t.title,
          'Title',
          (v) => x.commit({ ...t, title: v }),
          {
            fontSize: S.detailTitle,
            fontWeight: '700',
            paddingHorizontal: 8,
            textDecorationLine: t.completed ? 'line-through' : 'none',
            color: t.completed ? c.sub : c.text,
          },
          { placeholder: '', multiline: true, submitBehavior: 'blurAndSubmit' },
        ),
        x.input(
          t.notes,
          'Description',
          (v) => x.commit({ ...t, notes: v }),
          { fontSize: 16, lineHeight: 22, paddingHorizontal: 8, marginTop: 8, color: c.sub },
          { placeholder: '', multiline: true },
        ),
        t.checks.length > 0 && checklist(x),
        subOpen && subtaskList(x, subtasks),
        (t.attachments?.length ?? 0) > 0 && attachmentList(x),
        t.tags.length > 0 && x.box({ paddingHorizontal: 8 }, tagChips(x, t.tags)),
      ),
    ),
    x.row(
      { height: 40, marginTop: 0, marginBottom: -25, marginLeft: -10 },
      x.button('Tag', 'Tags', x.open('tags'), c.text, S.icon),
      x.button(
        'ListChecks',
        t.checks.length ? 'Turn checklist into text' : 'Turn into checklist',
        checklistToggle(x),
        t.checks.length ? c.blue : c.text,
        S.icon,
      ),
      x.button('Paperclip', 'Attach file', { action: 'attach' }, c.text, S.icon),
    ),
  ]
}

/** TickTick's text/checklist switch: each line of the description becomes an item, and back. */
function checklistToggle(x: Ctx): Patch {
  const { t, m } = x
  if (t.checks.length)
    return x.commit({
      ...t,
      notes: [t.notes, ...t.checks.map((c) => c.title)].filter(Boolean).join('\n'),
      checks: [],
    })
  const lines = t.notes
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const checks = (lines.length ? lines : ['']).map((title, i) => ({
    id: `${m.now}-${i}`,
    title,
    done: false,
  }))
  return {
    ...x.commit({ ...t, notes: '', checks }),
    fieldsPatch: { [F.focus]: checks[checks.length - 1].id },
  }
}

function checklist(x: Ctx) {
  const { t, m, c } = x
  const set = (checks: Task['checks']) => x.commit({ ...t, checks })
  const add = (after: number, title: string): Patch => {
    const id = uid(t.checks, m.now)
    const checks = [
      ...t.checks.slice(0, after + 1),
      { id, title, done: false },
      ...t.checks.slice(after + 1),
    ]
    return { ...set(checks), fieldsPatch: { [F.focus]: id, [F.check]: '' } }
  }
  return x.box(
    { marginTop: 12 },
    t.checks.map((item, i) =>
      x.el(
        'view',
        {
          key: 'check-' + item.id,
          style: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingLeft: 8 },
        },
        {},
        x.tap(
          `Toggle check ${item.id}`,
          item.done ? `Uncheck ${item.title}` : `Check ${item.title}`,
          set(t.checks.map((k) => (k.id === item.id ? { ...k, done: !k.done } : k))),
          { width: 32, height: 40, justifyContent: 'center' },
          x.icon(item.done ? 'SquareCheck' : 'Square', 19, item.done ? c.muted : c.sub),
        ),
        x.input(
          item.title,
          'Item',
          (v) => set(t.checks.map((k) => (k.id === item.id ? { ...k, title: v } : k))),
          {
            flex: 1,
            fontSize: 16,
            color: item.done ? c.muted : c.text,
            textDecorationLine: item.done ? 'line-through' : 'none',
          },
          {
            key: 'check-input-' + item.id,
            testID: `Check ${item.id}`,
            autoFocus: x.f(F.focus) === item.id,
            submitBehavior: 'submit',
            returnKeyType: 'next',
          },
          { submit: add(i, '') },
        ),
        x.tap(
          `Delete check ${item.id}`,
          `Delete ${item.title || 'item'}`,
          set(t.checks.filter((k) => k.id !== item.id)),
          { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
          x.icon('X', 16, c.muted),
        ),
      ),
    ),
    x.row(
      { minHeight: 40, paddingLeft: 8 },
      x.box({ width: 32 }, x.icon('Plus', 19, c.muted)),
      x.input(
        x.f(F.check),
        'Add item',
        (v) => ({ fieldsPatch: { [F.check]: v } }),
        { flex: 1, fontSize: 16 },
        { submitBehavior: 'submit', returnKeyType: 'next' },
        { submit: x.f(F.check).trim() ? add(t.checks.length - 1, x.f(F.check).trim()) : {} },
      ),
    ),
  )
}

function subtaskList(x: Ctx, subtasks: Task[]) {
  const { t, m, c } = x
  const title = x.f(F.sub).trim()
  const nestable = level(m.data.tasks, t.id) < maxDepth
  const add: Patch =
    title && nestable
      ? {
          save: {
            tasks: [
              {
                ...blankTask(m.now, t.list, null),
                id: uid(m.data.tasks, m.now),
                section: t.section,
                title,
                parent: t.id,
              },
              ...m.data.tasks,
            ],
          },
          fieldsPatch: { [F.sub]: '' },
        }
      : {}
  return x.box(
    { marginTop: 12 },
    x.text('Subtasks', 13, c.muted, { paddingHorizontal: 8, marginBottom: 2 }),
    subtasks.map((s) =>
      x.el(
        'view',
        {
          key: 'sub-' + s.id,
          style: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingLeft: 8 },
        },
        {},
        checkbox(
          x,
          `Complete subtask ${s.id}`,
          s,
          { save: { tasks: toggleTask(m.data.tasks, s, m.now) } },
          16,
        ),
        x.tap(
          `Open subtask ${s.id}`,
          `Open ${s.title || 'subtask'}`,
          { editor: s, quick: false, fieldsPatch: clearFields(true) },
          { flex: 1, minHeight: 40, justifyContent: 'center', marginLeft: 4 },
          x.text(
            s.title || 'Untitled',
            16,
            s.completed ? c.muted : c.text,
            { textDecorationLine: s.completed ? 'line-through' : 'none' },
            { numberOfLines: 1 },
          ),
        ),
        s.date && x.text(chipLabel(s, m.now, x.time24), 13, overdue(s, m.now) ? c.red : c.blue),
      ),
    ),
    nestable &&
      x.row(
        { minHeight: 40, paddingLeft: 8 },
        x.box({ width: 27 }, x.icon('Plus', 17, c.muted)),
        x.input(
          x.f(F.sub),
          'Add subtask',
          (v) => ({ fieldsPatch: { [F.sub]: v } }),
          { flex: 1, fontSize: 16 },
          { autoFocus: x.f(F.focus) === 'sub', submitBehavior: 'submit', returnKeyType: 'next' },
          { submit: add },
        ),
      ),
  )
}

/** Attachments are stored as `<uuid>_<original name>`; people see the original name. */
export const fileName = (file: string) => file.replace(/^[a-f0-9-]{36}_/i, '')

function attachmentList(x: Ctx) {
  const { t, c } = x
  return x.box(
    { marginTop: 12 },
    (t.attachments ?? []).map((file) =>
      x.el(
        'view',
        {
          key: 'file-' + file,
          style: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingLeft: 8 },
        },
        {},
        x.tap(
          `Open file ${file}`,
          `Open ${fileName(file)}`,
          { action: 'preview', file },
          { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 40 },
          x.icon('Paperclip', 16, c.sub),
          x.text(fileName(file), 15, c.text, { flex: 1, marginLeft: 8 }, { numberOfLines: 1 }),
        ),
        x.tap(
          `Remove file ${file}`,
          `Remove ${fileName(file)}`,
          x.commit({ ...t, attachments: (t.attachments ?? []).filter((a) => a !== file) }),
          { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
          x.icon('X', 16, c.muted),
        ),
      ),
    ),
  )
}

// ——— Priority popover ———

/** The flag's four choices on a raised card (picker.png). */
function priorityCard(x: Ctx, style: ViewStyle): Node {
  const { t, c } = x
  return x.box(
    {
      width: S.popoverWidth,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: popover(x),
      zIndex: 2,
      elevation: 8,
      shadowColor: '#000',
      shadowOpacity: 0.3,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      ...style,
    },
    PRIORITIES.map((p) =>
      x.el(
        'press',
        {
          accessibilityRole: 'button',
          accessibilityLabel: p.label,
          accessibilityState: { selected: t.priority === p.value },
          testID: `Priority ${p.value}`,
          key: `Priority ${p.value}`,
          style: { flexDirection: 'row', alignItems: 'center', height: S.popoverRow, paddingLeft: 18 },
        },
        { press: { ...x.commit({ ...t, priority: p.value }), ...x.back } },
        x.icon('Flag', 22, p.color || c.sub),
        x.text(p.label, 16, c.text, { marginLeft: 12 }),
      ),
    ),
  )
}
/** Tapping beside the popover closes it, as an Android popup menu does. */
const besidePopover = (x: Ctx) =>
  x.press('Close priority', x.back, {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
  })
function priorityMenu(x: Ctx, style: ViewStyle): Child[] {
  return [besidePopover(x), priorityCard(x, { position: 'absolute', ...style })]
}
/**
 * Quick add's sheet. Its flag popover rises above the sheet (picker.png), and Android takes touches only inside a
 * parent's bounds, so the popover sits in a column above the sheet and overlaps it instead of overflowing it. That
 * column needs a slot `ui.sheet` lacks, so this mirrors `ui.sheet`. Keyed children keep the title input mounted,
 * and the keyboard up, while the popover opens and closes.
 */
function quickSheet(x: Ctx, popover: boolean): Node {
  const dismiss = popover ? x.back : DISMISS
  return x.el(
    'modal',
    {
      transparent: true,
      animationType: 'fade',
      visible: true,
      statusBarTranslucent: true,
      navigationBarTranslucent: true,
    },
    { close: dismiss },
    x.el(
      'keyboard',
      {
        behavior: 'padding',
        style: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#010101c7' },
      },
      {},
      x.press('Dismiss', dismiss, { flex: 1 }),
      x.el(
        'view',
        { key: 'column', style: { maxHeight: '92%' } },
        {},
        popover &&
          x.el(
            'view',
            { key: 'popover', style: { zIndex: 2, elevation: 8 } },
            {},
            priorityCard(x, { marginLeft: 47, marginBottom: -85 }),
          ),
        x.el(
          'view',
          {
            key: 'sheet',
            style: {
              backgroundColor: x.c.card,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              padding: 16,
              paddingBottom: 28,
            },
          },
          {},
          quick(x),
        ),
        popover &&
          x.el(
            'view',
            {
              key: 'beside',
              style: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1 },
            },
            {},
            besidePopover(x),
          ),
      ),
    ),
  )
}

// ——— Panels ———

function head(x: Ctx, title: string, ...right: Child[]) {
  return x.row(
    { height: 40, marginBottom: 8 },
    x.press(
      'Back',
      x.back,
      { width: 40, height: 40, justifyContent: 'center', marginLeft: -8, alignItems: 'center' },
      x.icon('ChevronLeft', S.icon, x.c.text),
    ),
    x.text(title, S.panelTitle, x.c.text, { fontWeight: '700', flex: 1 }),
    right,
  )
}
function option(
  x: Ctx,
  id: string,
  label: string,
  selected: boolean,
  patch: Patch,
  lead?: Child,
  style: ViewStyle = {},
) {
  return x.el(
    'press',
    {
      accessibilityRole: 'button',
      accessibilityLabel: label,
      accessibilityState: { selected },
      testID: id,
      key: id,
      style: { flexDirection: 'row', alignItems: 'center', minHeight: S.row, ...style },
    },
    { press: patch },
    lead,
    x.text(label, 16, selected ? x.c.blue : x.c.text, { flex: 1, marginLeft: lead ? 14 : 0 }),
    selected && x.icon('Check', 20, x.c.blue),
  )
}
function footer(x: Ctx, left?: { label: string; patch: Patch }, done: Patch = x.back) {
  const link = (label: string, patch: Patch, color: string) =>
    x.press(
      label,
      patch,
      { height: 44, paddingHorizontal: 16, justifyContent: 'center' },
      x.text(label, 16, color, { fontWeight: '600' }),
    )
  return x.row(
    { marginTop: 12, marginHorizontal: -16 },
    left && link(left.label, left.patch, x.c.red),
    spacer(x),
    link('Done', done, x.c.blue),
  )
}
const settingRow = (x: Ctx, icon: string, label: string, value: string, patch: Patch, clear?: Patch) =>
  x.row(
    { height: S.settingRow },
    x.press(
      label,
      patch,
      {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        height: S.settingRow,
        paddingLeft: 18,
        paddingRight: clear ? 0 : 12,
      },
      x.icon(icon, 19, x.c.sub),
      x.text(label, 16, x.c.text, { flex: 1, marginLeft: 12 }),
      x.text(value, 15, x.c.muted, { maxWidth: '59%' }, { numberOfLines: 1 }),
      !clear && x.icon('ChevronRight', 18, x.c.muted, { style: { marginLeft: 6 } }),
    ),
    clear &&
      x.press(
        'Clear ' + label,
        clear,
        { width: 40, height: S.settingRow, alignItems: 'center', justifyContent: 'center' },
        x.icon('X', 17, x.c.muted),
      ),
  )
const settingsCard = (x: Ctx, style: ViewStyle, ...rows: Child[]) =>
  x.box({ backgroundColor: raised(x), borderRadius: 16, overflow: 'hidden', ...style }, rows)
const reminderRow = (x: Ctx) =>
  settingRow(
    x,
    'AlarmClock',
    'Reminder',
    x.t.reminder === null ? 'None' : reminderLabel(x.t.reminder, !!x.t.time, x.time24),
    x.open('reminder'),
    x.t.reminder === null ? undefined : x.commit({ ...x.t, reminder: null }),
  )
const clearDate = (x: Ctx) =>
  x.press(
    'Clear date',
    { ...x.commit(withDate(x.t, null)), ...x.back },
    { height: 44, alignItems: 'center', justifyContent: 'center' },
    x.text('Clear date', 16, x.c.sub),
  )
/**
 * The date sheet's top bar (calendarPicker.png): X puts back what the sheet opened with, ✓ keeps the changes. A pull
 * down on the bar dismisses the sheet the way X does.
 */
function dateHead(x: Ctx, tab: 'date' | 'duration') {
  const { c } = x
  const saved = x.f(F.undo)
  const cancel: Patch = saved ? { ...x.commit(restore(x.t, saved)), ...x.back } : x.back
  const tabButton = (id: 'date' | 'duration', label: string) =>
    x.tap(
      `Tab ${label}`,
      label,
      id === tab ? {} : { panel: 'editor/' + id },
      { height: 48, justifyContent: 'center', marginRight: 28 },
      x.text(label, 17, id === tab ? c.blue : c.sub, { fontWeight: '700' }),
      x.box({
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 2,
        height: 3,
        borderRadius: 2,
        backgroundColor: id === tab ? c.blue : 'transparent',
      }),
    )
  const bar = x.row(
    { height: 48, marginTop: -8, marginBottom: 18 },
    x.tap(
      'Cancel',
      'Cancel',
      cancel,
      {
        width: 48,
        height: 48,
        marginLeft: -12,
        marginRight: 6,
        alignItems: 'center',
        justifyContent: 'center',
      },
      x.icon('X', 26, c.text),
    ),
    tabButton('date', 'Date'),
    tabButton('duration', 'Duration'),
    spacer(x),
    x.tap(
      'Done',
      'Done',
      x.back,
      { width: 48, height: 48, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
      x.icon('Check', 28, c.text),
    ),
  )
  return x.el('view', { testID: 'Date header' }, { swipeDown: cancel }, bar)
}

/** The boxed day number or weekday the date shortcuts show. */
const dayGlyph = (x: Ctx, label: string, color = x.c.blue) =>
  x.box(
    {
      width: 32,
      height: 30,
      borderRadius: 7,
      borderWidth: 2.5,
      borderColor: color,
      alignItems: 'center',
      justifyContent: 'center',
    },
    x.text(label, label.length > 2 ? 11 : 13, color, { fontWeight: '700' }),
  )

/** Pick Date opens the full editor sheet. Other enabled choices act immediately. */
function scheduleChooser(x: Ctx): Node {
  const { t, m, c } = x
  const { today, tomorrow, nextMonday } = shortcutDays(m.now)
  const set = (date: Day | null) => x.commit(withDate(t, date), DISMISS)
  const skipped = skipRecurrence(m.data.tasks, t)
  const choice = (label: string, lead: Child, patch: Patch | null) =>
    x.el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: label,
        accessibilityState: { disabled: !patch },
        testID: 'Schedule ' + label,
        key: label,
        disabled: !patch,
        style: { width: '33.333%', height: 92, alignItems: 'center', justifyContent: 'center' },
      },
      { press: patch ?? {} },
      x.box({ height: 34, justifyContent: 'center' }, lead),
      x.text(
        label,
        13,
        patch ? c.text : c.muted,
        { marginTop: 8, textAlign: 'center', lineHeight: 15, paddingHorizontal: 4 },
        { numberOfLines: 2, adjustsFontSizeToFit: true },
      ),
    )
  const row = (...kids: Child[]) => x.row({ flexWrap: 'nowrap' }, kids)
  return x.el(
    'modal',
    {
      transparent: true,
      animationType: 'fade',
      visible: true,
      statusBarTranslucent: true,
      navigationBarTranslucent: true,
    },
    { close: DISMISS },
    x.el(
      'view',
      {
        style: {
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#010101c7',
        },
      },
      {},
      x.press('Dismiss schedule', DISMISS, {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      }),
      x.el(
        'view',
        {
          accessibilityViewIsModal: true,
          testID: 'Schedule chooser',
          style: {
            width: 310,
            borderRadius: 16,
            paddingVertical: 18,
            backgroundColor: popover(x),
          },
        },
        {},
        row(
          choice('Today', dayGlyph(x, String(parseISO(today).getDate())), set(today)),
          choice('Tomorrow', x.icon('Sunrise', 32, c.blue), set(tomorrow)),
          choice('Next Monday', dayGlyph(x, 'MO'), set(nextMonday)),
        ),
        row(
          choice('Pick Date', x.icon('CalendarDays', 30, c.blue), { panel: 'editor/date' }),
          choice(
            'Skip the Recurrence',
            x.icon('CalendarArrowUp', 30, skipped ? c.blue : c.muted),
            skipped && x.commit(skipped, DISMISS),
          ),
          choice('Clear', x.icon('CalendarX', 30, c.blue), set(null)),
        ),
      ),
    ),
  )
}

const PANELS: Record<Exclude<Panel, 'priority' | 'time' | 'schedule'>, (x: Ctx) => Child[]> = {
  date(x) {
    const { t, m, c } = x
    const { today, tomorrow, nextMonday } = shortcutDays(m.now)
    const month = x.f(F.month) || (t.date ?? today).slice(0, 7)
    const first = parseISO(month + '-01')
    const shift = (n: number): Patch => ({
      fieldsPatch: { [F.month]: format(addMonths(first, n), 'yyyy-MM') },
    })
    const pick = (d: Day) => x.commit(withDate(t, d), { fieldsPatch: { [F.month]: d.slice(0, 7) } })
    const glyph = (label: string) => dayGlyph(x, label)
    const shortcut = (label: string, lead: Child, patch: Patch, selected: boolean) =>
      x.press(
        label,
        patch,
        { width: '25%', alignItems: 'center' },
        x.box({ height: 36, justifyContent: 'center' }, lead),
        x.text(
          label,
          13,
          selected ? c.blue : c.sub,
          { marginTop: 10, textAlign: 'center', lineHeight: 15 },
          { numberOfLines: 2, adjustsFontSizeToFit: true },
        ),
      )
    const morning = x.commit(withTime(withDate(t, tomorrow), '09:00', m.now), {
      fieldsPatch: { [F.month]: tomorrow.slice(0, 7) },
    })
    const sameYear = month.slice(0, 4) === today.slice(0, 4)
    return [
      dateHead(x, 'date'),
      x.row(
        { alignItems: 'flex-start', minHeight: 76, marginHorizontal: -7 },
        shortcut('Today', glyph(String(parseISO(today).getDate())), pick(today), t.date === today),
        shortcut(
          'Tomorrow',
          x.icon('Sunrise', 34, c.blue),
          pick(tomorrow),
          t.date === tomorrow && t.time !== '09:00',
        ),
        shortcut('Next Monday', glyph('MO'), pick(nextMonday), t.date === nextMonday),
        shortcut(
          'Tomorrow Morning',
          x.icon('Sun', 36, c.blue),
          morning,
          t.date === tomorrow && t.time === '09:00',
        ),
      ),
      x.row(
        { height: 48, marginTop: 14 },
        x.text(format(first, sameYear ? 'MMMM' : 'MMMM yyyy'), 17, c.text, {
          fontWeight: '700',
          flex: 1,
          marginLeft: 4,
        }),
        x.tap(
          'Previous month',
          'Previous month',
          shift(-1),
          { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
          x.icon('ChevronLeft', 22, c.sub),
        ),
        x.tap(
          'Next month',
          'Next month',
          shift(1),
          { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -11 },
          x.icon('ChevronRight', 22, c.sub),
        ),
      ),
      x.row(
        { height: 26, marginTop: -4, marginHorizontal: -6 },
        weekdayHeads(m.data.prefs.weekStart).map((d) =>
          x.el(
            'view',
            { key: 'head-' + d, style: { flex: 1, alignItems: 'center' } },
            {},
            x.text(d, 13, c.muted),
          ),
        ),
      ),
      x.el(
        'view',
        { style: { marginHorizontal: -6 } },
        { swipeLeft: shift(1), swipeRight: shift(-1) },
        monthGrid(month, m.data.prefs.weekStart).map((week, i) =>
          x.el(
            'view',
            { key: 'week-' + i, style: { flexDirection: 'row' } },
            {},
            week.map((d) => {
              if (!d.startsWith(month))
                return x.el('view', {
                  testID: 'Blank ' + d,
                  key: 'blank-' + d,
                  style: { flex: 1, height: S.day },
                })
              const selected = d === (t.date ?? today)
              return x.tap(
                `Day ${d}`,
                format(parseISO(d), 'EEEE, MMMM d'),
                pick(d),
                { flex: 1, height: S.day, alignItems: 'center', justifyContent: 'center' },
                x.box(
                  {
                    width: S.dayCircle,
                    height: S.dayCircle,
                    borderRadius: S.dayCircle / 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: selected ? c.blue : 'transparent',
                  },
                  x.text(
                    String(parseISO(d).getDate()),
                    S.dayText,
                    selected ? 'white' : d === today ? c.blue : c.text,
                    { fontWeight: '400' },
                  ),
                ),
              )
            }),
          ),
        ),
      ),
      settingsCard(
        x,
        { marginTop: 8 },
        settingRow(
          x,
          'Clock',
          'Time',
          t.time
            ? timeLabel(t.time, x.time24) + (t.endTime ? ' - ' + timeLabel(t.endTime, x.time24) : '')
            : 'None',
          x.open('time'),
          t.time ? x.commit(withTime(t, null, m.now)) : undefined,
        ),
        reminderRow(x),
        settingRow(
          x,
          'Repeat',
          'Repeat',
          repeatLabel(t.repeat, t.anchor ?? t.date, t.interval),
          x.open('repeat'),
          t.repeat !== 'none' ? x.commit(withRepeat(t, 'none')) : undefined,
        ),
      ),
      t.date ? clearDate(x) : x.box({ height: 44 }),
    ]
  },
  duration(x) {
    const { t, m, c } = x
    const length = lengthOf(t)
    const at = (date: Day | null | undefined, time: string | null | undefined) =>
      date ? dateLabel({ date, time: time ?? null }, m.now, x.time24) : 'None'
    const chip = (n: number | null, label: string) =>
      x.tap(
        `Duration ${label}`,
        label,
        x.commit(withLength(t, n)),
        { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' },
        x.box(
          {
            paddingHorizontal: 5,
            height: 32,
            borderRadius: 16,
            justifyContent: 'center',
            backgroundColor: length === n ? c.blue : 'transparent',
          },
          x.text(label, 15, length === n ? 'white' : c.text),
        ),
      )
    return [
      dateHead(x, 'duration'),
      settingsCard(
        x,
        {},
        settingRow(x, 'Clock', 'Start', at(t.date, t.time), x.open('time')),
        settingRow(
          x,
          'Hourglass',
          'End',
          t.endTime ? at(t.endDate ?? t.date, t.endTime) : 'None',
          t.time
            ? { panel: 'editor/time', fieldsPatch: { [F.from]: 'duration', [F.end]: '1' } }
            : x.open('time'),
          t.endTime ? x.commit(withLength(t, null)) : undefined,
        ),
      ),
      t.time
        ? x.row(
            { marginTop: 10 },
            (
              [
                [null, 'None'],
                [30, '30m'],
                [60, '1h'],
                [90, '1.5h'],
                [120, '2h'],
                [180, '3h'],
              ] as const
            ).map(([n, label]) => chip(n, label)),
          )
        : x.text('Pick a start time to give the task a length.', 14, c.muted, {
            marginTop: 12,
            marginLeft: 4,
          }),
      settingsCard(
        x,
        { marginTop: 14 },
        reminderRow(x),
        settingRow(
          x,
          'Repeat',
          'Repeat',
          repeatLabel(t.repeat, t.anchor ?? t.date, t.interval),
          x.open('repeat'),
          t.repeat !== 'none' ? x.commit(withRepeat(t, 'none')) : undefined,
        ),
      ),
      t.date && clearDate(x),
    ]
  },
  reminder(x) {
    const { t, m } = x
    const timed = !!t.time
    const set = (r: number | null): Patch => ({
      ...x.commit(r === null ? { ...t, reminder: null } : { ...dated(t, m.now), reminder: r }),
      ...x.back,
    })
    const custom = x.f(F.custom)
    const minutes = /^\d{1,6}$/.test(custom.trim()) ? Number(custom.trim()) : null
    return [
      head(x, 'Reminder'),
      option(x, 'Reminder none', 'None', t.reminder === null, set(null)),
      reminderChoices(timed).map((r) =>
        option(x, `Reminder ${r}`, reminderLabel(r, timed, x.time24), t.reminder === r, set(r)),
      ),
      t.reminder !== null &&
        !reminderChoices(timed).includes(t.reminder) &&
        option(x, 'Reminder custom', reminderLabel(t.reminder, timed, x.time24), true, x.back),
      x.row(
        {
          height: 44,
          borderRadius: 10,
          backgroundColor: x.c.line,
          paddingHorizontal: 12,
          marginTop: 8,
        },
        x.input(
          custom,
          'Minutes before',
          (v) => ({ fieldsPatch: { [F.custom]: v.replace(/[^0-9]/g, '') } }),
          { flex: 1 },
          { keyboardType: 'number-pad', returnKeyType: 'done' },
          { submit: minutes === null ? {} : set(minutes) },
        ),
      ),
      footer(x, undefined, minutes === null ? x.back : set(minutes)),
    ]
  },
  repeat(x) {
    const { t, m, c } = x
    const base = dated(t, m.now)
    const from = base.anchor ?? base.date
    const every = intervalOf(t)
    const set = (repeat: Task['repeat'], interval = 1): Patch => ({
      ...x.commit(withRepeat(repeat === 'none' ? t : base, repeat, interval)),
      ...x.back,
    })
    const typed = x.f(F.custom)
    const custom = typed.trim() ? parseRepeat(typed) : null
    return [
      head(x, 'Repeat'),
      (['none', 'daily', 'weekly', 'weekdays', 'monthly', 'yearly'] as const).map((r) =>
        option(x, `Repeat ${r}`, repeatLabel(r, from), t.repeat === r && every === 1, set(r)),
      ),
      every > 1 && option(x, 'Repeat custom', repeatLabel(t.repeat, from, every), true, x.back),
      x.row(
        {
          height: 44,
          borderRadius: 10,
          backgroundColor: c.line,
          paddingHorizontal: 12,
          marginTop: 8,
        },
        x.input(
          typed,
          'Every 3 days, 2 weeks…',
          (v) => ({ fieldsPatch: { [F.custom]: v } }),
          { flex: 1 },
          { returnKeyType: 'done' },
          { submit: custom ? set(custom.repeat, custom.interval) : {} },
        ),
      ),
      typed.trim() && !custom ? x.text('Not a repeat yet', 13, c.red, { marginTop: 4 }) : null,
      footer(x, undefined, custom ? set(custom.repeat, custom.interval) : typed.trim() ? {} : x.back),
    ]
  },
  tags(x) {
    const { t, m, c } = x
    const typed = x.f(F.tag).trim().replace(/^#+/, '').replace(/\s+/g, '-')
    const all = union(m.data.tags, t.tags)
    const shown = typed ? all.filter((tag) => tag.toLowerCase().includes(typed.toLowerCase())) : all
    const has = (tag: string) => t.tags.some((s) => s.toLowerCase() === tag.toLowerCase())
    const create: Patch = typed
      ? {
          ...x.commit(
            { ...t, tags: union(t.tags, [typed]) },
            { save: { tags: union(m.data.tags, [typed]) } },
          ),
          fieldsPatch: { [F.tag]: '' },
        }
      : {}
    return [
      head(x, 'Tags'),
      x.row(
        {
          height: 44,
          borderRadius: 10,
          backgroundColor: c.line,
          paddingHorizontal: 12,
          marginBottom: 4,
        },
        x.icon('Hash', 18, c.muted),
        x.input(
          x.f(F.tag),
          'Add or search tags',
          (v) => ({ fieldsPatch: { [F.tag]: v } }),
          { flex: 1, marginLeft: 8 },
          { autoCapitalize: 'none', returnKeyType: 'done' },
          { submit: create },
        ),
      ),
      x.el(
        'scroll',
        { style: { maxHeight: 320 }, keyboardShouldPersistTaps: 'handled' },
        {},
        typed &&
          !all.some((tag) => tag.toLowerCase() === typed.toLowerCase()) &&
          option(x, 'Create tag', `Create "#${typed}"`, false, create, x.icon('Plus', 20, c.blue)),
        shown.map((tag) =>
          option(
            x,
            `Tag ${tag}`,
            tag,
            has(tag),
            x.commit({
              ...t,
              tags: has(tag)
                ? t.tags.filter((s) => s.toLowerCase() !== tag.toLowerCase())
                : [...t.tags, tag],
            }),
            x.icon('Tag', 20, x.c.sub),
          ),
        ),
        !all.length &&
          !typed &&
          x.text('No tags yet. Type one above.', 15, c.muted, { paddingVertical: 12 }),
      ),
      footer(x),
    ]
  },
  list(x) {
    const { t, m } = x
    const move = (list: string, section: string): Patch => {
      if (list === t.list && section === t.section) return x.back
      const next = { ...t, list, section, parent: undefined }
      const tasks = m.quick ? m.data.tasks : moveBranches(m.data.tasks, [t.id], list, section)
      return { ...x.commit(next, {}, tasks), ...x.back }
    }
    return [
      x.el('view', { testID: 'Move to header' }, { swipeDown: x.back }, head(x, 'Move to')),
      x.el(
        'scroll',
        { style: { maxHeight: 420 }, keyboardShouldPersistTaps: 'handled' },
        {},
        x.lists.map((l) => [
          option(
            x,
            `List ${l.id}`,
            l.name,
            t.list === l.id && !t.section,
            move(l.id, ''),
            l.icon ? x.text(l.icon, 20) : x.icon('Inbox', 20, x.c.sub),
          ),
          l.sections.map((s) =>
            option(
              x,
              `Section ${l.id} ${s}`,
              s,
              t.list === l.id && t.section === s,
              move(l.id, s),
              x.icon('CornerDownRight', 16, x.c.muted),
              { paddingLeft: 28, minHeight: 40 },
            ),
          ),
        ]),
      ),
    ]
  },
  menu(x) {
    const { t, m, c } = x
    const item = (icon: string, label: string, patch: Patch, color = c.text) =>
      x.press(
        label,
        patch,
        { flexDirection: 'row', alignItems: 'center', height: S.row },
        x.icon(icon, 20, color),
        x.text(label, 16, color, { marginLeft: 14 }),
      )
    const pin = item(t.pinned ? 'PinOff' : 'Pin', t.pinned ? 'Unpin' : 'Pin', {
      ...x.commit({ ...t, pinned: !t.pinned }),
      ...x.close,
    })
    const kind = item(
      t.kind === 'note' ? 'SquareCheck' : 'StickyNote',
      t.kind === 'note' ? 'Convert to task' : 'Convert to note',
      { ...x.commit({ ...t, kind: t.kind === 'note' ? 'task' : 'note' }), ...x.close },
    )
    if (m.quick)
      return [
        head(x, 'More'),
        item('AlarmClock', 'Reminder', x.open('reminder')),
        item('Repeat', 'Repeat', x.open('repeat')),
        item('Paperclip', 'Attach file', { panel: '', action: 'attach' }),
        pin,
        kind,
      ]
    const tasks = upsert(m.data.tasks, t)
    const restored = arrange(tasks, [t.id], 'restore', m.now)
    const copy: Task = {
      ...t,
      id: uid(tasks, m.now),
      created: m.now,
      completed: null,
      skipped: undefined,
      snooze: undefined,
      successorOf: undefined,
      checks: t.checks.map((k) => ({ ...k })),
    }
    const at = tasks.findIndex((s) => s.id === t.id)
    const confirm = x.f(F.confirm) === '1'
    return [
      head(x, 'More'),
      pin,
      level(tasks, t.id) < maxDepth &&
        item('ListTree', 'Add subtask', {
          panel: '',
          fieldsPatch: { ...clearFields(true), [F.subOpen]: '1', [F.focus]: 'sub' },
        }),
      !t.completed &&
        !t.deleted &&
        t.kind !== 'note' &&
        item('X', "Won't Do", {
          ...DISMISS,
          save: { tasks: toggleTask(tasks, t, m.now, true) },
          undo: { tasks, expires: m.now + 5000 },
        }),
      item('Copy', 'Duplicate', {
        ...x.close,
        save: { tasks: [...tasks.slice(0, at + 1), copy, ...tasks.slice(at + 1)] },
      }),
      kind,
      t.deleted
        ? [
            item('Undo2', 'Restore', {
              ...x.commit(restored.find((s) => s.id === t.id) ?? without(t, 'deleted'), {}, restored),
              ...x.close,
            }),
            item(
              'Trash2',
              confirm ? 'Tap again to delete forever' : 'Delete forever',
              confirm
                ? { ...DISMISS, save: { tasks: arrange(tasks, [t.id], 'purge', m.now) } }
                : { fieldsPatch: { [F.confirm]: '1' } },
              c.red,
            ),
          ]
        : item(
            'Trash2',
            'Move to Trash',
            {
              ...DISMISS,
              ...trashTask(tasks, t, m.now),
            },
            c.red,
          ),
    ]
  },
}
