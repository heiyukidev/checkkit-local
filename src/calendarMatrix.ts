import { tasksInOpenLists, blankTask, day, type Patch, type Task } from './model'
import type { Node, UI } from './ui'
import { dayLabel, quadrantTasks, quadrants, timeLabel } from './calendarDates'
import { checkbox, heading, item, newTask, openTask, tap, toggle } from './calendarParts'

type Quadrant = (typeof quadrants)[number]
const move = (t: Task): Patch => ({ panel: 'matrix/move', fields: { id: t.id } })

function row(u: UI, t: Task): Node {
  const { m, c, el, text } = u
  const today = day(m.now)
  const name = t.title || 'Untitled'
  const when = t.date
    ? dayLabel(t.date, today) + (t.time ? ' ' + timeLabel(t.time, m.data.prefs.time24) : '')
    : ''
  return el(
    'view',
    { key: t.id, className: 'flex-row items-center', style: { minHeight: 38, paddingRight: 10 } },
    { swipeRight: toggle(u, t), swipeLeft: move(t) },
    tap(
      u,
      'Complete ' + name,
      { press: toggle(u, t) },
      { width: 36, height: 38, alignItems: 'center', justifyContent: 'center' },
      checkbox(u, t, 15),
    ),
    el(
      'press',
      {
        testID: 'Open ' + name,
        accessibilityLabel: name,
        style: { flex: 1, minHeight: 38, justifyContent: 'center', paddingVertical: 5 },
      },
      { press: openTask(t), longPress: move(t) },
      text(name, 14, c.text, {}, { numberOfLines: 2 }),
      !!when && text(when, 11, t.date! < today ? c.red : c.muted, { marginTop: 1 }),
    ),
  )
}
function quadrant(u: UI, q: Quadrant): Node {
  const { m, c, el, box, row: line, text, button } = u
  const tasks = quadrantTasks(tasksInOpenLists(m.data), q.priority)
  return el(
    'view',
    {
      key: q.numeral,
      style: { flex: 1, backgroundColor: c.card, borderRadius: 15, overflow: 'hidden' },
    },
    {},
    line(
      { height: 42, paddingLeft: 12, paddingRight: 2, gap: 7 },
      box(
        {
          width: 20,
          height: 20,
          borderRadius: 6,
          backgroundColor: q.color,
          alignItems: 'center',
          justifyContent: 'center',
        },
        text(q.numeral, 10, 'white', { fontWeight: '800' }),
      ),
      text(q.name, 13, q.color, { fontWeight: '700', flex: 1 }, { numberOfLines: 1 }),
      button(
        'Plus',
        'Add to ' + q.name,
        newTask({ ...blankTask(m.now), priority: q.priority }),
        c.muted,
        18,
      ),
    ),
    tasks.length
      ? el(
          'scroll',
          {
            style: { flex: 1 },
            keyboardShouldPersistTaps: 'handled',
            showsVerticalScrollIndicator: false,
            contentContainerStyle: { paddingBottom: 8 },
          },
          {},
          tasks.map((t) => row(u, t)),
        )
      : box(
          { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 20 },
          text('No Tasks', 13, c.muted),
        ),
  )
}
/** The Eisenhower Matrix: open tasks in four quadrants by priority; long-press or swipe left on a task to move it. */
export function matrix(u: UI): Node {
  const { m, c, el, box, row, text, sheet, close } = u
  const task = m.panel === 'matrix/move' ? m.data.tasks.find((t) => t.id === m.fields.id) : undefined
  const to = (t: Task, priority: Task['priority']): Patch => ({
    ...close,
    save: { tasks: m.data.tasks.map((x) => (x.id === t.id ? { ...x, priority } : x)) },
  })
  return el(
    'view',
    { className: 'flex-1', style: { backgroundColor: c.bg } },
    {},
    row(
      { height: 59, paddingLeft: 18, paddingRight: 18 },
      text('Eisenhower Matrix', 21, c.text, { fontWeight: '700', flex: 1 }, { numberOfLines: 1 }),
    ),
    box(
      { flex: 1, paddingHorizontal: 11, paddingBottom: 11, gap: 8 },
      box(
        { flex: 1, flexDirection: 'row', gap: 8 },
        quadrant(u, quadrants[0]),
        quadrant(u, quadrants[1]),
      ),
      box(
        { flex: 1, flexDirection: 'row', gap: 8 },
        quadrant(u, quadrants[2]),
        quadrant(u, quadrants[3]),
      ),
    ),
    !m.editor &&
      task &&
      sheet(
        close,
        heading(u, task.title || 'Untitled'),
        quadrants.map((q) =>
          item(
            u,
            'Square',
            'Move to ' + q.name,
            to(task, q.priority),
            task.priority === q.priority,
            q.color,
          ),
        ),
        item(u, 'Pencil', 'Open task', openTask(task)),
      ),
  )
}
