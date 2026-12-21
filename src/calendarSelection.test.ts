import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply } from './app'
import { fresh, initial } from './initial'
import { blankTask, type Habit, type Model, type Msg, type Task } from './model'
import { ui, type Node } from './ui'
import { calendar, matrix } from './calendar'

// Sunday 13 December 2026; the List view shows that week. A daily repeat shows a live row today and projections after.
const now = new Date(2026, 11, 13, 12, 0).getTime()
const task = (over: Partial<Task>): Task => ({ ...blankTask(now), ...over })
const milk = task({ id: 'milk', title: 'Buy milk', date: '2026-12-14', time: '09:00' })
const stretch = task({ id: 'stretch', title: 'Stretch', date: '2026-12-13', repeat: 'daily' })
const late = task({ id: 'late', title: 'Pay rent', date: '2026-12-10' })
const trip = task({ id: 'trip', title: 'Trip', date: '2026-12-15', endDate: '2026-12-17' })
const later = task({ id: 'later', title: 'Renew passport', date: '2027-01-20' })
const habit: Habit = {
  id: 'h',
  name: 'Read',
  icon: '',
  color: '#4772fa',
  goal: 1,
  unit: 'Count',
  section: 'Others',
  start: '2026-12-01',
  days: [],
  logs: {},
}

function model(view = 'agenda', over: Partial<Model> = {}): Model {
  const data = fresh(now)
  const m = initial(
    {
      ...data,
      onboarded: true,
      tasks: [...data.tasks, milk, stretch, late, trip, later],
      habits: [...data.habits, habit],
      prefs: { ...data.prefs, calendarView: view, calendarHint: true },
    },
    now,
  )
  return { ...m, tab: 'calendar', ...over }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const render = (m: Model, screen = calendar) => screen(ui(makeHelper({}, undefined), m))
const elements = (root: Node) =>
  [...View.nodes(root)].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const all = (m: Model, id: string) => elements(render(m)).filter((n) => n.props.testID === id)
const has = (m: Model, id: string) => all(m, id).length > 0
function find(m: Model, id: string, index = 0) {
  const node = all(m, id)[index]
  if (!node) throw new Error(`No "${id}"`)
  return node
}
const handler = (m: Model, id: string, event = 'press', index = 0) =>
  find(m, id, index).handlers[event] as Msg | undefined
const press = (m: Model, id: string, event = 'press', index = 0) => {
  const h = handler(m, id, event, index)
  if (!h) throw new Error(`No ${event} on "${id}"`)
  return apply(m, h.patch)
}
const selection = (m: Model) => (m.fields.selection || '').split(',').filter(Boolean).sort()

describe('Calendar List selection', () => {
  it('enters selection on a hold with the task checked, without touching the notebook', () => {
    const m = model()
    const held = press(m, 'Open Buy milk', 'longPress')
    expect(held.panel).toBe('select')
    expect(selection(held)).toEqual(['milk'])
    expect(held.data.tasks).toBe(m.data.tasks)
    const shown = View.textOf(render(held))
    expect(shown).toContain('1 Selected')
    expect(has(held, 'Deselect Buy milk')).toBe(true)
    expect(has(held, 'Select Pay rent')).toBe(true)
    // The toolbar replaces the add button and offers the bulk actions.
    for (const id of [
      'Select All',
      'Date selected',
      'Move selected',
      'Trash selected',
      'More for selected',
    ])
      expect(has(held, id)).toBe(true)
    expect(has(held, 'Add task')).toBe(false)
    expect(has(held, 'Calendar views')).toBe(false)
    // Rows lose their swipe actions while selecting.
    expect(find(held, 'Open Buy milk').handlers.swipeLeft).toBeUndefined()
  })
  it('toggles day groups independently, keeps habits visible and prevents accidental navigation', () => {
    const held = press(model(), 'Open Buy milk', 'longPress')
    const both = press(held, 'Select day 2026-12-13')
    expect(selection(both)).toEqual(['milk', 'stretch'])
    expect(selection(press(both, 'Deselect day 2026-12-13'))).toEqual(['milk'])
    expect(View.textOf(render(held))).toContain('Read')
    expect(has(held, 'Swipe Skip Read')).toBe(false)
    expect(handler(held, 'Select Sun, Dec 13', 'longPress')).toBeUndefined()
    const menu = press(held, 'More for selected')
    expect(has(menu, 'Pin')).toBe(true)
  })
  it('toggles rows by tap, hold or circle and cancels without changes', () => {
    const held = press(model(), 'Open Buy milk', 'longPress')
    const two = press(held, 'Open Pay rent')
    expect(selection(two)).toEqual(['late', 'milk'])
    expect(View.textOf(render(two))).toContain('2 Selected')
    expect(two.editor).toBeNull()
    const one = press(two, 'Deselect Buy milk')
    expect(selection(one)).toEqual(['late'])
    expect(selection(press(one, 'Open Pay rent', 'longPress'))).toEqual([])
    const closed = press(two, 'Close selection')
    expect(closed.panel).toBe('')
    expect(closed.data.tasks).toBe(two.data.tasks)
    expect(has(closed, 'Add task')).toBe(true)
    expect(has(closed, 'Complete Buy milk')).toBe(true)
  })
  it('selects every visible live row, but no repeat yet to come or habit', () => {
    const held = press(model(), 'Open Buy milk', 'longPress')
    const everything = press(held, 'Select All')
    expect(selection(everything)).toEqual(['late', 'milk', 'stretch', 'trip'])
    expect(View.textOf(render(everything))).toContain('4 Selected')
    expect(has(everything, 'Deselect All')).toBe(true)
    expect(selection(press(everything, 'Deselect All'))).toEqual([])
  })
  it('keeps a repeat yet to come and a habit out of the selection', () => {
    const m = model()
    // Today's Stretch row is live; the next ones are projections that share its id.
    expect(all(m, 'Open Stretch').length).toBeGreaterThan(1)
    expect(handler(m, 'Open Stretch', 'longPress', 0)!.patch.panel).toBe('select')
    expect(handler(m, 'Open Stretch', 'longPress', 1)!.patch.panel).toBe('calendar/move')
    const held = press(m, 'Open Stretch', 'longPress', 0)
    expect(selection(held)).toEqual(['stretch'])
    // One circle for the live row; the projections stay inert.
    expect(all(held, 'Deselect Stretch').length).toBe(1)
    expect(handler(held, 'Open Stretch', 'press', 1)).toBeUndefined()
    expect(handler(held, 'Open Stretch', 'longPress', 1)).toBeUndefined()
    // A habit hold still opens its progress, never the selection.
    const habitHold = handler(m, 'Open Read on 2026-12-13', 'longPress')!.patch
    expect(habitHold.panel).not.toBe('select')
  })
  it('keeps the reschedule hold on the other calendar views and the Matrix', () => {
    expect(press(model('month', { date: '2026-12-14' }), 'Open Buy milk', 'longPress').panel).toBe(
      'calendar/move',
    )
    expect(press(model('schedule'), 'Open Buy milk', 'longPress')).toMatchObject({
      panel: 'calendar/move',
      fields: { id: 'milk' },
    })
    const quadrants = model('agenda', { tab: 'matrix' })
    const hold = elements(render(quadrants, matrix)).find((n) => n.props.testID === 'Open Buy milk')!
    expect((hold.handlers.longPress as Msg).patch.panel).toBe('matrix/move')
    // A selection left over from another screen doesn't change the other views.
    const stale = model('schedule', { panel: 'select', fields: { selection: 'milk' } })
    expect(has(stale, 'Add task')).toBe(true)
    expect(has(stale, 'Complete Buy milk')).toBe(true)
  })
  it('opens a task on a tap outside selection', () => {
    expect(press(model(), 'Open Buy milk')).toMatchObject({ editor: milk, quick: false })
  })
})
