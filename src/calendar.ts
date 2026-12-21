import { habitDetail } from './habits'
import { habitSwipeRow } from './habitSwipes'
import { checkIn, habitDone, habitDue, habitSkipped, replaceHabit } from './habits-logic'
import { clockOf } from './editor-dates'
import { allTags } from './listSettings'
import { tasksInOpenLists, blankTask, day, type Day, type Patch, type Task } from './model'
import type { Child, Node, UI } from './ui'
import {
  agendaDays,
  calendarViews,
  completedShown,
  dayLabel,
  dayOfMonth,
  entriesOn,
  filterOf,
  fmt,
  hintShown,
  hourLabel,
  layout,
  monthGrid,
  overdue,
  parseTime,
  predecessorIds,
  reschedule,
  sameMonth,
  shift,
  shiftMonth,
  timeLabel,
  viewOf,
  weekOf,
  type Block,
  type CalendarView,
  type Entry,
  type Shown,
  type WeekStart,
} from './calendarDates'
import {
  card,
  empty,
  heading,
  item,
  keyedTap,
  listColor,
  monthPicker,
  newTask,
  openTask,
  tap,
  taskRow,
  tint,
} from './calendarParts'
import {
  selecting as isSelecting,
  selectionHeader,
  selectionSheet,
  selectionToolbar,
} from './taskSelection'
export { matrix } from './calendarMatrix'
export { countdown } from './calendarCountdown'

const HOUR = 60
const CELL = 60
const viewNames: Record<CalendarView, [label: string, icon: string]> = {
  agenda: ['Week Agenda', 'LayoutList'],
  day: ['Day', 'Calendar1'],
  week: ['Week', 'CalendarRange'],
  month: ['Month', 'Calendar'],
  schedule: ['Schedule', 'ListOrdered'],
  year: ['Year', 'LayoutGrid'],
  threeDay: ['3 Day', 'Columns3'],
}
const weekColor = (u: UI) => (u.c.dark ? '#5c5c5c' : '#a3a3a3')

/** What every part of the calendar needs from one render. */
type Ctx = {
  u: UI
  today: Day
  selected: Day
  start: WeekStart
  tasks: Task[]
  shown: Shown
  /** Adds the dismissal of the first-run "Tap to go today" hint to a patch, while it shows. */
  seen: (p: Patch) => Patch
  /** A new task on `d`, in the filtered list or with the filtered tag. */
  draft: (d: Day, time?: string | null) => Task
  /** Opens the reschedule sheet for a task. */
  move: (t: Task) => Patch
  pref: (name: string, value: unknown) => Patch
}

export function calendar(u: UI): Node {
  const { m, c, el, row, text, button, fab } = u
  const prefs = m.data.prefs
  const today = day(m.now)
  const selected = m.date || today
  const savedFilter = filterOf(prefs)
  const filter =
    savedFilter.startsWith('list:') &&
    !m.data.lists.some((l) => l.id === savedFilter.slice(5) && !l.archived)
      ? ''
      : savedFilter
  const hint = hintShown(prefs)
  const x: Ctx = {
    u,
    today,
    selected,
    start: prefs.weekStart,
    tasks: tasksInOpenLists(m.data),
    shown: { filter, completed: completedShown(prefs), succeeded: predecessorIds(m.data.tasks) },
    seen: (p) =>
      hint
        ? { ...p, save: { ...p.save, prefs: { ...(p.save?.prefs ?? prefs), calendarHint: true } } }
        : p,
    draft: (d, time = null) => {
      const t = blankTask(m.now, filter.startsWith('list:') ? filter.slice(5) : 'inbox', d)
      if (filter.startsWith('tag:')) t.tags = [filter.slice(4)]
      return { ...t, time }
    },
    move: (t) => ({ panel: 'calendar/move', fields: { id: t.id } }),
    pref: (name, value) => ({ panel: '', fields: {}, save: { prefs: { ...prefs, [name]: value } } }),
  }
  const view = viewOf(prefs)
  // Selection mode belongs to the List view; the other views keep a hold for rescheduling.
  const selecting = view === 'agenda' && isSelecting(m)
  const body =
    view === 'day'
      ? dayView(x)
      : view === 'week'
        ? weekView(x, weekOf(selected, x.start), 'week')
        : view === 'threeDay'
          ? weekView(x, [selected, shift(selected, 1), shift(selected, 2)], 'three')
          : view === 'year'
            ? yearView(x)
            : view === 'month'
              ? monthView(x)
              : view === 'schedule'
                ? schedule(x)
                : agenda(x)
  return el(
    'view',
    { className: 'flex-1', style: { backgroundColor: c.bg } },
    {},
    selecting
      ? selectionHeader(u)
      : row(
          { height: 56, paddingLeft: 16, paddingRight: 2, gap: 5 },
          tap(
            u,
            'Go to today',
            { press: x.seen({ date: today }) },
            { flex: 1, height: 56, justifyContent: 'center' },
            text(
              fmt(selected, selected.slice(0, 4) === today.slice(0, 4) ? 'MMMM' : 'MMMM yyyy'),
              20,
              c.text,
              { fontWeight: '700' },
              { numberOfLines: 1 },
            ),
          ),
          button('LayoutList', 'Calendar views', { panel: 'calendar/views', fields: {} }, c.text, 24),
          button(
            'ListFilter',
            'Filter calendar',
            { panel: 'calendar/filter', fields: {} },
            filter ? c.blue : c.text,
            24,
          ),
          button('EllipsisVertical', 'Calendar options', { panel: 'calendar/more', fields: {} }),
        ),
    body,
    selecting ? selectionToolbar(u, selectableIds(x)) : fab('Add task', newTask(x.draft(selected))),
    !selecting && hint && tooltip(u, x.seen({ date: today })),
    !m.editor && m.panel.startsWith('calendar/') && panels(x),
    !m.editor && selecting && selectionSheet(u),
  )
}

function tooltip(u: UI, patch: Patch) {
  return tap(
    u,
    'Tap to go today',
    { press: patch },
    {
      position: 'absolute',
      left: 8,
      top: 51,
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 6,
      backgroundColor: '#2c2c2c',
    },
    u.box({
      position: 'absolute',
      left: 50,
      top: -5,
      width: 12,
      height: 12,
      backgroundColor: '#2c2c2c',
      transform: [{ rotate: '45deg' }],
    }),
    u.text('Tap to go today', 14, '#ededed'),
  )
}

/**
 * The week strip: weekday names over dates, the selected one in a filled circle; swipe for the next or previous week.
 * In the List view a pull down expands it into the selected month and a pull up folds it back; expanded, it pages months.
 */
function strip(x: Ctx): Node {
  const { u, selected, seen } = x
  const { el, row, box, text } = u
  const expandable = viewOf(u.m.data.prefs) === 'agenda'
  const expanded = expandable && u.m.fields[STRIP_MONTH] === '1'
  const weeks = expanded ? monthGrid(selected, x.start) : [weekOf(selected, x.start)]
  const toggle = (open: boolean): Patch => ({ fieldsPatch: { [STRIP_MONTH]: open ? '1' : '' } })
  const weekdays = row(
    { height: 24 },
    weeks[0].map((d) => box({ flex: 1, alignItems: 'center' }, text(fmt(d, 'EEE'), 12, weekColor(u)))),
  )
  return el(
    'view',
    {},
    isSelecting(u.m)
      ? {}
      : expanded
        ? {
            swipeLeft: seen({ date: shiftMonth(selected, 1) }),
            swipeRight: seen({ date: shiftMonth(selected, -1) }),
            swipeUp: toggle(false),
          }
        : {
            swipeLeft: seen({ date: shift(selected, 7) }),
            swipeRight: seen({ date: shift(selected, -7) }),
            ...(expandable && { swipeDown: toggle(true) }),
          },
    expandable && !isSelecting(u.m)
      ? u.press(expanded ? 'Collapse month' : 'Expand month', toggle(!expanded), {}, weekdays)
      : weekdays,
    weeks.map((w) =>
      el(
        'view',
        { key: w[0], className: 'flex-row items-center', style: { height: 33 } },
        {},
        w.map((d) => stripDay(x, d, expanded && !sameMonth(d, selected))),
      ),
    ),
  )
}
/** Marks the List view's date strip as expanded into a month, until a pull up or leaving the screen clears it. */
const STRIP_MONTH = 'stripMonth'
function stripDay(x: Ctx, d: Day, dim: boolean): Node {
  const { u, selected, today, seen } = x
  const { c, box, text } = u
  const on = d === selected
  return tap(
    u,
    'Select ' + fmt(d, 'EEE, MMM d'),
    isSelecting(u.m) ? {} : { press: seen({ date: d }), longPress: newTask(x.draft(d)) },
    {
      flex: 1,
      height: 33,
      alignItems: 'center',
      justifyContent: 'center',
      opacity: dim ? 0.35 : 1,
    },
    box(
      {
        width: 32,
        height: 32,
        borderRadius: 16,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? c.blue : 'transparent',
      },
      text(String(dayOfMonth(d)), 16, on ? 'white' : d === today ? c.blue : c.text),
    ),
  )
}

function entryRow(x: Ctx, e: Entry, late = false): Node {
  const { u } = x
  const t = e.task
  const label = late
    ? fmt(t.date!, 'MMM d')
    : t.time && e.kind !== 'span'
      ? timeLabel(t.time, u.m.data.prefs.time24)
      : undefined
  return taskRow(u, t, {
    label,
    labelColor: late ? u.c.red : undefined,
    future: e.kind === 'repeat',
    move: x.move(t),
    selectable: viewOf(u.m.data.prefs) === 'agenda',
  })
}
/** The tasks the List view shows that Select All covers: overdue and dated rows, not repeats yet to come or habits. */
function selectableIds(x: Ctx): string[] {
  const days = agendaDays(x.selected, x.start)
  const late = days[0] === x.today ? overdue(x.tasks, x.today, x.shown.filter) : []
  const dated = days.flatMap((d) =>
    entriesOn(x.tasks, d, x.shown)
      .filter((e) => e.kind !== 'repeat')
      .map((e) => e.task),
  )
  return [...new Set([...late, ...dated].map((t) => t.id))]
}
function scheduledHabits(x: Ctx, date: Day) {
  const { data } = x.u.m
  if (x.shown.filter || data.prefs.calendarHabits === false) return []
  return data.habits.filter(
    (h) =>
      (habitDue(h, date, x.start) || (!h.archived && habitSkipped(h, date))) &&
      (x.shown.completed || !habitDone(h, date)),
  )
}
function habitRows(x: Ctx, date: Day, compact = false) {
  const { u } = x
  return scheduledHabits(x, date).map((h) => {
    const done = habitDone(h, date)
    const open = { ...habitDetail(h), date }
    const log: Patch =
      date > x.today ? open : { save: { habits: replaceHabit(u.m.data.habits, checkIn(h, date)) } }
    const title = h.icon + ' ' + h.name
    if (isSelecting(u.m))
      return u.row(
        { height: 44, paddingHorizontal: 16, gap: 12 },
        u.text(title, 16, u.c.text, { flex: 1 }),
        u.text((h.logs[date] ?? 0) + '/' + h.goal, 13, u.c.sub),
      )
    if (compact)
      return keyedTap(
        u,
        'habit-' + h.id,
        'View ' + h.name + ' on ' + date,
        { press: open },
        {
          backgroundColor: tint(u, h.color),
          height: 18,
          justifyContent: 'center',
          borderRadius: 4,
          paddingHorizontal: 3,
          opacity: done ? 0.5 : 1,
        },
        u.text(title, 10, u.c.text, {}, { numberOfLines: 1 }),
      )
    const row = u.el(
      'view',
      {
        key: 'habit-' + h.id,
        style: { flexDirection: 'row', alignItems: 'center', height: 44, opacity: done ? 0.55 : 1 },
      },
      {},
      u.press(
        (date > x.today ? 'View ' : 'Check in ') + h.name + ' on ' + date,
        log,
        { width: 52, height: 44, justifyContent: 'center', alignItems: 'center' },
        u.box(
          {
            height: 18,
            width: 18,
            borderRadius: 9,
            borderColor: h.color,
            borderWidth: 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: done ? h.color : 'transparent',
          },
          done && u.icon('Check', 13, u.c.card),
        ),
      ),
      tap(
        u,
        'Open ' + h.name + ' on ' + date,
        { press: open, longPress: open },
        { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', paddingRight: 16 },
        u.text(title, 16, u.c.text, { flex: 1 }, { numberOfLines: 1 }),
        u.text(habitSkipped(h, date) ? 'Skipped' : (h.logs[date] ?? 0) + '/' + h.goal, 13, u.c.sub),
      ),
    )
    return habitSwipeRow(u, h, date, row, 'calendar')
  })
}
/** One card per day that has tasks, and the overdue ones first when the days start today. */
function cards(x: Ctx, days: Day[]): Node[] {
  const { u, today, shown } = x
  const out: Node[] = []
  const late = days[0] === today ? overdue(x.tasks, today, shown.filter) : []
  if (late.length)
    out.push(
      card(
        u,
        'overdue',
        'Overdue',
        late.map((t) => entryRow(x, { task: t, kind: 'due' }, true)),
        late.map((t) => t.id),
      ),
    )
  for (const d of days) {
    const entries = entriesOn(x.tasks, d, shown)
    const habits = habitRows(x, d)
    if (entries.length || habits.length)
      out.push(
        card(
          u,
          d,
          dayLabel(d, today),
          [...entries.map((e) => entryRow(x, e)), ...habits],
          entries.filter((e) => e.kind !== 'repeat').map((e) => e.task.id),
        ),
      )
  }
  return out
}
function list(x: Ctx, key: string, blocks: Node[], none: string): Node {
  return blocks.length
    ? x.u.el(
        'scroll',
        {
          key,
          style: { flex: 1 },
          keyboardShouldPersistTaps: 'handled',
          showsVerticalScrollIndicator: false,
          contentContainerStyle: { paddingHorizontal: 10, paddingBottom: 100 },
        },
        {},
        blocks,
      )
    : empty(x.u, 'CalendarCheck', none, 'Tap + to add a task.')
}
const agenda = (x: Ctx): Child => [
  strip(x),
  list(x, 'agenda', cards(x, agendaDays(x.selected, x.start)), 'No tasks this week'),
]
const schedule = (x: Ctx): Child =>
  list(
    x,
    'schedule',
    cards(
      x,
      Array.from({ length: 60 }, (_, i) => shift(x.selected, i)),
    ),
    'Nothing scheduled',
  )

const allDay = (e: Entry) => !e.task.time || e.kind === 'span'
function chip(x: Ctx, e: Entry, small = false): Node {
  const { u } = x
  const t = e.task
  const name = t.title || 'Untitled'
  return keyedTap(
    u,
    t.id,
    'Open ' + name,
    { press: openTask(t), longPress: x.move(t) },
    {
      backgroundColor: tint(u, listColor(u, t)),
      borderRadius: 4,
      paddingHorizontal: small ? 3 : 8,
      height: small ? 16 : 28,
      justifyContent: 'center',
      opacity: t.completed ? 0.5 : 1,
    },
    u.text(
      name,
      small ? 10 : 13,
      u.c.text,
      { textDecorationLine: t.completed ? 'line-through' : 'none' },
      { numberOfLines: 1 },
    ),
  )
}
function block(x: Ctx, b: Block, days: Day[], i: number, gutter: number): Node {
  const narrow = days.length > 1
  const { u } = x
  const t = b.task
  const name = t.title || 'Untitled'
  const color = listColor(u, t)
  const time24 = u.m.data.prefs.time24
  return keyedTap(
    u,
    t.id,
    'Open ' + name,
    {
      press: openTask(t),
      longPress: x.move(t),
      drag:
        t.date !== days[i] || t.completed
          ? undefined
          : (dx, dy) => {
              const column = (u.m.width - gutter) / days.length
              const destination = Math.min(days.length - 1, Math.max(0, i + Math.round(dx / column)))
              const date = days[destination]
              const minutes = Math.max(0, Math.min(1439, b.top + 15 * Math.round(dy / 15)))
              if (date === t.date && minutes === b.top) return {}
              return x.seen({
                date,
                save: { tasks: reschedule(u.m.data.tasks, t.id, date, clockOf(minutes)) },
              })
            },
    },
    {
      position: 'absolute',
      top: b.top + 1,
      height: b.height - 2,
      left: `${(b.lane / b.lanes) * 100}%`,
      width: `${100 / b.lanes}%`,
      paddingHorizontal: 1,
    },
    u.box(
      {
        flex: 1,
        borderRadius: 4,
        backgroundColor: tint(u, color),
        borderLeftWidth: 3,
        borderLeftColor: color,
        paddingHorizontal: narrow ? 2 : 6,
        paddingVertical: 2,
        opacity: t.completed ? 0.5 : 1,
        overflow: 'hidden',
      },
      u.text(
        name,
        narrow ? 10 : 13,
        u.c.text,
        { fontWeight: '500', textDecorationLine: t.completed ? 'line-through' : 'none' },
        { numberOfLines: narrow ? 4 : Math.max(1, Math.floor(b.height / 18)) },
      ),
      !narrow &&
        b.height >= 40 &&
        u.text(
          timeLabel(t.time!, time24) + (t.endTime ? ' – ' + timeLabel(t.endTime, time24) : ''),
          11,
          u.c.sub,
        ),
    ),
  )
}
/** Hours down the side and one column per day; tap an empty hour to add a task at that time. */
function timeline(x: Ctx, key: string, days: Day[], timed: Task[][], gutter: number): Node {
  const { u, today } = x
  const { c, el, box, row, text } = u
  const time24 = u.m.data.prefs.time24
  const now = new Date(u.m.now)
  const nowMinute = now.getHours() * 60 + now.getMinutes()
  const first = days.includes(today) ? Math.max(0, now.getHours() - 1) : 8
  const hours = Array.from({ length: 24 }, (_, h) => h)
  return el(
    'scroll',
    {
      key,
      style: { flex: 1 },
      contentOffset: { x: 0, y: first * HOUR },
      showsVerticalScrollIndicator: false,
      contentContainerStyle: { paddingTop: 8, paddingBottom: 100 },
    },
    {},
    row(
      { alignItems: 'flex-start' },
      box(
        { width: gutter },
        hours.map((h) =>
          box(
            { height: HOUR, alignItems: 'flex-end', paddingRight: 6 },
            h > 0 && text(hourLabel(h, time24), 11, c.muted, { marginTop: -7 }),
          ),
        ),
      ),
      days.map((d, i) =>
        el(
          'view',
          {
            key: d,
            style: {
              flex: 1,
              height: 24 * HOUR,
              borderLeftWidth: days.length > 1 ? 1 : 0,
              borderColor: c.line,
            },
          },
          {},
          hours.map((h) => {
            const at = String(h).padStart(2, '0') + ':00'
            return tap(
              u,
              'New task on ' + fmt(d, 'MMM d') + ' at ' + at,
              { press: newTask(x.draft(d, at)) },
              { height: HOUR, borderTopWidth: 1, borderColor: c.line },
            )
          }),
          layout(timed[i]).map((b) => block(x, b, days, i, gutter)),
          d === today &&
            el(
              'view',
              {
                pointerEvents: 'none',
                style: {
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: nowMinute - 1,
                  height: 2,
                  backgroundColor: c.red,
                },
              },
              {},
            ),
        ),
      ),
    ),
  )
}
function dayView(x: Ctx): Child {
  const { u, selected, seen } = x
  const entries = entriesOn(x.tasks, selected, x.shown)
  const allDayEntries = entries.filter(allDay)
  const habits = habitRows(x, selected, true)
  return [
    strip(x),
    (allDayEntries.length > 0 || habits.length > 0) &&
      u.el(
        'view',
        {
          style: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
            paddingHorizontal: 11,
            paddingVertical: 6,
            borderBottomWidth: 1,
            borderColor: u.c.line,
          },
        },
        {},
        allDayEntries.map((e) => chip(x, e)),
        habits,
      ),
    u.el(
      'view',
      { style: { flex: 1 } },
      {
        swipeLeft: seen({ date: shift(selected, 1) }),
        swipeRight: seen({ date: shift(selected, -1) }),
      },
      timeline(
        x,
        'day-' + selected,
        [selected],
        [entries.filter((e) => !allDay(e)).map((e) => e.task)],
        52,
      ),
    ),
  ]
}
/** Timelines side by side: the week, or the selected day and the two after it; a swipe pages by as many days. */
function weekView(x: Ctx, days: Day[], key: string): Child {
  const { u, selected, today, seen } = x
  const { c, el, box, row, text } = u
  const per = days.map((d) => entriesOn(x.tasks, d, x.shown))
  const allDayPer = per.map((es, i) => [
    ...es.filter(allDay).map((e) => chip(x, e, true)),
    ...habitRows(x, days[i], true),
  ])
  const openDay = (d: Day): Patch => ({ ...x.pref('calendarView', 'day'), date: d })
  const swipe = {
    swipeLeft: seen({ date: shift(selected, days.length) }),
    swipeRight: seen({ date: shift(selected, -days.length) }),
  }
  return [
    el(
      'view',
      {},
      swipe,
      row(
        { height: 52, paddingLeft: 40 },
        days.map((d) => {
          const on = d === selected
          return tap(
            u,
            'Select ' + fmt(d, 'EEE, MMM d'),
            { press: seen({ date: d }), longPress: openDay(d) },
            { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
            text(fmt(d, 'EEE'), 12, weekColor(u)),
            box(
              {
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? c.blue : 'transparent',
              },
              text(String(dayOfMonth(d)), 15, on ? 'white' : d === today ? c.blue : c.text),
            ),
          )
        }),
      ),
      allDayPer.some((es) => es.length > 0) &&
        row(
          {
            paddingLeft: 40,
            paddingBottom: 4,
            alignItems: 'flex-start',
            borderBottomWidth: 1,
            borderColor: c.line,
          },
          allDayPer.map((es, i) =>
            el(
              'view',
              { key: days[i], style: { flex: 1, gap: 2, paddingHorizontal: 1 } },
              {},
              es.slice(0, 2),
              es.length > 2 &&
                tap(
                  u,
                  'More on ' + fmt(days[i], 'MMM d'),
                  { press: openDay(days[i]) },
                  { alignItems: 'center' },
                  text('+' + (es.length - 2), 10, c.muted),
                ),
            ),
          ),
        ),
    ),
    el(
      'view',
      { style: { flex: 1 } },
      swipe,
      timeline(
        x,
        key + '-' + days[0],
        days,
        per.map((es) => es.filter((e) => !allDay(e)).map((e) => e.task)),
        40,
      ),
    ),
  ]
}
function monthView(x: Ctx): Child {
  const { u, selected, today, seen } = x
  const { c, el, box, row, text } = u
  const weeks = monthGrid(selected, x.start)
  const cell = (d: Day) => {
    const on = d === selected
    const entries = entriesOn(x.tasks, d, x.shown)
    const count = entries.length + scheduledHabits(x, d).length
    const shown = count > 2 ? entries.slice(0, 1) : entries
    return tap(
      u,
      'Select ' + fmt(d, 'EEE, MMM d'),
      { press: seen({ date: d }), longPress: newTask(x.draft(d)) },
      {
        flex: 1,
        height: CELL,
        alignItems: 'stretch',
        paddingTop: 3,
        gap: 2,
        opacity: sameMonth(d, selected) ? 1 : 0.35,
      },
      box(
        {
          alignSelf: 'center',
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: on ? c.blue : 'transparent',
        },
        text(String(dayOfMonth(d)), 13, on ? 'white' : d === today ? c.blue : c.text),
      ),
      shown.map((e) =>
        el(
          'view',
          {
            key: e.task.id,
            style: {
              marginHorizontal: 2,
              height: 14,
              borderRadius: 3,
              paddingHorizontal: 2,
              justifyContent: 'center',
              backgroundColor: tint(u, listColor(u, e.task)),
              opacity: e.task.completed ? 0.5 : 1,
            },
          },
          {},
          text(e.task.title || 'Untitled', 9, c.text, {}, { numberOfLines: 1 }),
        ),
      ),
      count > shown.length && text('+' + (count - shown.length), 9, c.muted, { textAlign: 'center' }),
    )
  }
  const entries = entriesOn(x.tasks, selected, x.shown)
  const label = dayLabel(selected, today)
  const habits = habitRows(x, selected)
  return [
    row(
      { height: 26 },
      weeks[0].map((d) =>
        box({ flex: 1, alignItems: 'center' }, text(fmt(d, 'EEE'), 12, weekColor(u))),
      ),
    ),
    el(
      'view',
      {},
      {
        swipeLeft: seen({ date: shiftMonth(selected, 1) }),
        swipeRight: seen({ date: shiftMonth(selected, -1) }),
      },
      weeks.map((w) =>
        el(
          'view',
          { key: w[0], style: { flexDirection: 'row', borderTopWidth: 1, borderColor: c.line } },
          {},
          w.map(cell),
        ),
      ),
    ),
    list(
      x,
      'month-' + selected,
      entries.length || habits.length
        ? [card(u, selected, label, [...entries.map((e) => entryRow(x, e)), ...habits])]
        : [],
      'No tasks ' + (label.includes(',') ? 'on ' + label : label.toLowerCase()),
    ),
  ]
}

/** Twelve small months of the selected day's year; tap a month to open it, swipe for the next or previous year. */
function yearView(x: Ctx): Child {
  const { u, selected, today, seen } = x
  const { c, el, box, row, text } = u
  const year = selected.slice(0, 4)
  const busy = (d: Day) => entriesOn(x.tasks, d, x.shown).length > 0 || scheduledHabits(x, d).length > 0
  const month = (index: number) => {
    const first = year + '-' + String(index + 1).padStart(2, '0') + '-01'
    const current = sameMonth(first, today)
    return tap(
      u,
      'Open ' + fmt(first, 'MMMM yyyy'),
      {
        press: {
          ...x.pref('calendarView', 'month'),
          date: sameMonth(first, selected) ? selected : first,
        },
      },
      { flex: 1, paddingHorizontal: 4, paddingVertical: 8, gap: 4 },
      text(
        fmt(first, 'MMMM'),
        14,
        current ? c.blue : c.text,
        { fontWeight: '700' },
        { numberOfLines: 1 },
      ),
      monthGrid(first, x.start, 6).map((week) =>
        row(
          { height: 14 },
          week.map((d) => {
            const inMonth = sameMonth(d, first)
            const isToday = inMonth && d === today
            return box(
              { flex: 1, height: 14, alignItems: 'center', justifyContent: 'center' },
              inMonth &&
                box(
                  {
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isToday ? c.blue : 'transparent',
                  },
                  text(String(dayOfMonth(d)), 8, isToday ? 'white' : d === selected ? c.blue : c.text, {
                    fontWeight: d === selected || busy(d) ? '700' : '400',
                  }),
                ),
            )
          }),
        ),
      ),
    )
  }
  return el(
    'view',
    { style: { flex: 1 } },
    {
      swipeLeft: seen({ date: shiftMonth(selected, 12) }),
      swipeRight: seen({ date: shiftMonth(selected, -12) }),
    },
    el(
      'scroll',
      {
        key: 'year-' + year,
        style: { flex: 1 },
        contentContainerStyle: { paddingHorizontal: 8, paddingBottom: 96 },
      },
      {},
      text(year, 22, c.text, { fontWeight: '700', paddingHorizontal: 4, paddingVertical: 6 }),
      [0, 3, 6, 9].map((start) =>
        row(
          { alignItems: 'flex-start' },
          [0, 1, 2].map((i) => month(start + i)),
        ),
      ),
    ),
  )
}

function panels(x: Ctx): Node | null {
  const { u, today } = x
  const { m, el, sheet, close } = u
  const prefs = m.data.prefs
  const p = m.panel
  if (p === 'calendar/views')
    return sheet(
      close,
      heading(u, 'View'),
      calendarViews.map((v) =>
        item(u, viewNames[v][1], viewNames[v][0], x.pref('calendarView', v), viewOf(prefs) === v),
      ),
    )
  if (p === 'calendar/filter') {
    const f = x.shown.filter
    const tags = allTags(m)
    return sheet(
      close,
      heading(u, 'Filter'),
      el(
        'scroll',
        { style: { maxHeight: m.height * 0.6 }, keyboardShouldPersistTaps: 'handled' },
        {},
        item(u, 'Layers', 'All', x.pref('calendarFilter', ''), f === ''),
        m.data.lists
          .filter((l) => !l.archived)
          .map((l) =>
            item(
              u,
              'List',
              [l.icon, l.name].filter(Boolean).join(' '),
              x.pref('calendarFilter', 'list:' + l.id),
              f === 'list:' + l.id,
            ),
          ),
        tags.map((tag) =>
          item(u, 'Hash', tag, x.pref('calendarFilter', 'tag:' + tag), f === 'tag:' + tag),
        ),
      ),
    )
  }
  if (p === 'calendar/more') {
    const done = completedShown(prefs)
    return sheet(
      close,
      heading(u, 'Calendar'),
      item(
        u,
        'CircleDot',
        prefs.calendarHabits === false ? 'Show Habits' : 'Hide Habits',
        x.pref('calendarHabits', prefs.calendarHabits === false),
      ),
      item(u, 'CalendarCheck', 'Go to Today', { ...close, date: today }),
      item(
        u,
        'SquareCheck',
        done ? 'Hide Completed' : 'Show Completed',
        x.pref('calendarCompleted', !done),
      ),
    )
  }
  const task = m.data.tasks.find((t) => t.id === m.fields.id)
  return p === 'calendar/move' && task ? moveSheet(x, task) : null
}
/** Reschedule: a quick day, any day from the month, a time, or off the calendar. */
function moveSheet(x: Ctx, task: Task): Node {
  const { u, today, selected } = x
  const { m, c, sheet, close, row, text, icon, input } = u
  const to = (date: Day | null, time?: string | null): Patch => ({
    ...close,
    save: { tasks: reschedule(m.data.tasks, task.id, date, time) },
  })
  const typed = m.fields.time ?? (task.time ? timeLabel(task.time, m.data.prefs.time24) : '')
  const time = parseTime(typed)
  const setTime: Patch = time ? to(task.date ?? selected, time) : {}
  const quick = (name: string, label: string, patch: Patch) =>
    tap(
      u,
      label,
      { press: patch },
      { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6 },
      icon(name, 22, c.blue),
      text(label, 12, c.sub),
    )
  return sheet(
    close,
    heading(u, task.title || 'Untitled'),
    row(
      { marginBottom: 6 },
      quick('Sun', 'Today', to(today)),
      quick('Sunrise', 'Tomorrow', to(shift(today, 1))),
      quick('CalendarArrowUp', 'Next Week', to(shift(today, 7))),
      quick('CalendarX', 'No Date', to(null)),
    ),
    monthPicker(u, {
      month: m.fields.month ?? task.date ?? selected,
      selected: task.date,
      today,
      weekStart: x.start,
      label: 'Move to',
      pick: (d) => to(d),
      nav: (month) => ({ fieldsPatch: { month } }),
    }),
    row(
      { gap: 10, height: 48 },
      icon('Clock', 19, c.sub),
      input(
        typed,
        'Time, like 9:30 or 6pm',
        (value) => ({ fieldsPatch: { time: value } }),
        { flex: 1, height: 44 },
        {},
        { submit: setTime },
      ),
      !!typed &&
        tap(
          u,
          'Set time',
          { press: setTime },
          { height: 44, paddingHorizontal: 10, justifyContent: 'center' },
          text('Set', 16, time ? c.blue : c.muted),
        ),
      !!task.time &&
        tap(
          u,
          'Clear time',
          { press: to(task.date, null) },
          { height: 44, paddingHorizontal: 10, justifyContent: 'center' },
          text('Clear', 16, c.sub),
        ),
    ),
    item(u, 'Pencil', 'Open task', openTask(task)),
  )
}
