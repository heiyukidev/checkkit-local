import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply } from './app'
import { fresh, initial } from './initial'
import { blankTask, type Countdown, type Model, type Msg, type Task } from './model'
import { decodeNotebook } from './notebook'
import { ui, type Node } from './ui'
import { calendar, countdown, matrix } from './calendar'
import {
  countdownDate,
  daysLeft,
  layout,
  monthGrid,
  occurs,
  parseTime,
  reschedule,
  timeLabel,
  weekOf,
} from './calendarDates'

// The reference capture: Sunday 13 December 2026, weeks start on Sunday, "Buy milk" tomorrow at 9:00 with a reminder.
const now = new Date(2026, 11, 13, 12, 0).getTime()
const task = (over: Partial<Task>): Task => ({ ...blankTask(now), ...over })
const milk = task({ id: 'milk', title: 'Buy milk', date: '2026-12-14', time: '09:00', reminder: 0 })
function model(
  over: Partial<Model> = {},
  tasks: Task[] = [milk],
  prefs: Record<string, unknown> = {},
): Model {
  const data = fresh(now)
  const m = initial(
    { ...data, onboarded: true, tasks: [...data.tasks, ...tasks], prefs: { ...data.prefs, ...prefs } },
    now,
  )
  return { ...m, tab: 'calendar', ...over }
}
// makeHelper is exported at runtime but left out of effect's typings; it is the helper a component view receives.
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
type Screen = typeof calendar
const render = (m: Model, screen: Screen = calendar) => screen(ui(makeHelper({}, undefined), m))
const elements = (root: Node) =>
  [...View.nodes(root)].filter((n): n is View.Element<Msg> => n._tag === 'Element')
function find(root: Node, id: string) {
  const node = elements(root).find((n) => n.props.testID === id)
  if (!node)
    throw new Error(
      `No "${id}"; have: ${elements(root)
        .map((n) => n.props.testID)
        .filter(Boolean)
        .join(', ')}`,
    )
  return node
}
const has = (root: Node, id: string) => elements(root).some((n) => n.props.testID === id)
const patchOf = (node: View.Element<Msg>, event: string) => {
  const handler = node.handlers[event]
  if (!handler) throw new Error(`No ${event} on ${String(node.props.testID)}`)
  return (handler as Msg).patch
}
const tap = (root: Node, id: string, event = 'press') => patchOf(find(root, id), event)
const type = (root: Node, id: string, value: string) =>
  (find(root, id).handlers.change as (v: unknown) => Msg)(value).patch
const press = (m: Model, id: string, screen: Screen = calendar, event = 'press') =>
  apply(m, tap(render(m, screen), id, event))
const text = (m: Model, screen: Screen = calendar) => View.textOf(render(m, screen))
const withView = (view: string, over: Partial<Model> = {}, tasks?: Task[]) =>
  model(over, tasks, { calendarView: view, calendarHint: true })
const find1 = (m: Model, id: string) => m.data.tasks.find((t) => t.id === id)!

describe('calendar dates', () => {
  it('lays out weeks from the chosen first day and months in whole weeks', () => {
    expect(weekOf('2026-12-16', 0)).toEqual([
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ])
    expect(weekOf('2026-12-13', 1)[0]).toBe('2026-12-07')
    expect(weekOf('2026-12-13', 6)[0]).toBe('2026-12-12')
    const grid = monthGrid('2026-12-13', 0)
    expect(grid.length).toBe(5)
    expect(grid[0][0]).toBe('2026-11-29')
    expect(grid[4][6]).toBe('2027-01-02')
    expect(monthGrid('2026-12-13', 0, 6).length).toBe(6)
  })
  it('shows a task on its day, across its span, and on each later repeat until it is done', () => {
    const daily = task({ date: '2026-12-13', repeat: 'daily' })
    expect(occurs(daily, '2026-12-12')).toBeNull()
    expect(occurs(daily, '2026-12-13')).toBe('due')
    expect(occurs(daily, '2027-03-01')).toBe('repeat')
    expect(occurs({ ...daily, completed: now }, '2026-12-14')).toBeNull()
    const weekdays = task({ date: '2026-12-14', repeat: 'weekdays' })
    expect(occurs(weekdays, '2026-12-18')).toBe('repeat')
    expect(occurs(weekdays, '2026-12-19')).toBeNull()
    expect(occurs(task({ date: '2026-12-14', repeat: 'weekly' }), '2026-12-21')).toBe('repeat')
    expect(occurs(task({ date: '2026-12-14', repeat: 'weekly' }), '2026-12-22')).toBeNull()
    const monthly = task({ date: '2027-01-31', repeat: 'monthly' })
    expect(occurs(monthly, '2027-02-28')).toBe('repeat')
    expect(occurs(monthly, '2027-03-30')).toBeNull()
    expect(occurs(monthly, '2027-03-31')).toBe('repeat')
    expect(occurs(task({ date: '2024-02-29', repeat: 'yearly' }), '2027-02-28')).toBe('repeat')
    const trip = task({ date: '2026-12-14', endDate: '2026-12-16' })
    expect(occurs(trip, '2026-12-16')).toBe('span')
    expect(occurs(trip, '2026-12-17')).toBeNull()
  })
  it('places overlapping timed tasks side by side', () => {
    const blocks = layout([
      task({ id: 'a', time: '09:00', endTime: '10:00' }),
      task({ id: 'b', time: '09:30' }),
      task({ id: 'c', time: '11:00' }),
      task({ id: 'd' }),
    ])
    expect(blocks.map((b) => [b.task.id, b.top, b.height, b.lane, b.lanes])).toEqual([
      ['a', 540, 60, 0, 2],
      ['b', 570, 60, 1, 2],
      ['c', 660, 60, 0, 1],
    ])
  })
  it('reschedules a task, keeping its span and length', () => {
    const trip = task({
      id: 't',
      date: '2026-12-14',
      endDate: '2026-12-16',
      time: '09:00',
      endTime: '10:30',
    })
    const [moved] = reschedule([trip], 't', '2026-12-20')
    expect([moved.date, moved.endDate, moved.time, moved.endTime]).toEqual([
      '2026-12-20',
      '2026-12-22',
      '09:00',
      '10:30',
    ])
    const [later] = reschedule([trip], 't', '2026-12-14', '14:00')
    expect([later.time, later.endTime]).toEqual(['14:00', '15:30'])
    const [off] = reschedule([trip], 't', null)
    expect([off.date, off.time, off.endDate, off.endTime]).toEqual([null, null, undefined, undefined])
  })
  it('reschedules an overnight task into the next day, and off the calendar without its reminder or repeat', () => {
    const late = task({
      id: 'n',
      date: '2026-12-14',
      time: '22:00',
      endDate: '2026-12-15',
      endTime: '01:00',
      reminder: 0,
      repeat: 'daily',
      interval: 2,
    })
    const [moved] = reschedule([late], 'n', '2026-12-20', '23:30')
    expect(moved).toMatchObject({
      date: '2026-12-20',
      time: '23:30',
      endDate: '2026-12-21',
      endTime: '02:30',
    })
    const conference = task({
      id: 'c',
      date: '2026-12-14',
      time: '09:00',
      endDate: '2026-12-16',
      endTime: '17:00',
    })
    const [allDay] = reschedule([conference], 'c', '2026-12-14', null)
    expect(allDay).toMatchObject({ time: null, endDate: '2026-12-16' })
    const [earlier] = reschedule([late], 'n', '2026-12-14', '20:00')
    expect(earlier).toMatchObject({ endDate: '2026-12-14', endTime: '23:00' })
    const [off] = reschedule([late], 'n', null)
    expect(off).toMatchObject({ date: null, time: null, reminder: null, repeat: 'none' })
    expect(off).not.toHaveProperty('interval')
  })
  it('projects custom intervals, and a monthly repeat on the 31st after a short month', () => {
    const every3 = task({ date: '2026-12-13', repeat: 'daily', interval: 3 })
    expect(occurs(every3, '2026-12-15')).toBeNull()
    expect(occurs(every3, '2026-12-16')).toBe('repeat')
    const feb = task({ date: '2027-02-28', repeat: 'monthly', anchor: '2027-01-31' })
    expect(occurs(feb, '2027-03-28')).toBeNull()
    expect(occurs(feb, '2027-03-31')).toBe('repeat')
    expect(occurs(feb, '2027-04-30')).toBe('repeat')
  })
  it('reads and writes times on either clock', () => {
    expect(
      ['9', '930', '09:30', '6pm', '6:15 PM', '12am', '12pm', '9:00AM', '25:00', '13pm', 'abc'].map(
        parseTime,
      ),
    ).toEqual([
      '09:00',
      '09:30',
      '09:30',
      '18:00',
      '18:15',
      '00:00',
      '12:00',
      '09:00',
      null,
      null,
      null,
    ])
    expect([
      timeLabel('09:00', false),
      timeLabel('13:05', false),
      timeLabel('00:00', false),
      timeLabel('09:00', true),
    ]).toEqual(['9:00AM', '1:05PM', '12:00AM', '09:00'])
  })
  it('counts down to the next anniversary of a yearly day', () => {
    const cd = (over: Partial<Countdown>): Countdown => ({
      id: 'x',
      name: 'x',
      date: '2020-03-01',
      icon: '🎉',
      color: '#4772fa',
      yearly: true,
      ...over,
    })
    expect(countdownDate(cd({}), '2026-12-13')).toBe('2027-03-01')
    expect(countdownDate(cd({ date: '2024-02-29' }), '2027-01-01')).toBe('2027-02-28')
    expect(countdownDate(cd({ date: '2026-12-13' }), '2026-12-13')).toBe('2026-12-13')
    expect(daysLeft(cd({ date: '2026-12-25', yearly: false }), '2026-12-13')).toBe(12)
    expect(daysLeft(cd({ date: '2026-12-01', yearly: false }), '2026-12-13')).toBe(-12)
  })
})

describe('Calendar', () => {
  it("matches the reference: the month, a Sunday-first week strip, and tomorrow's card with its time", () => {
    const m = model()
    const root = render(m)
    const shown = View.textOf(root)
    expect(shown.startsWith('December')).toBe(true)
    expect(shown).toContain('SunMonTueWedThuFriSat' + '13141516171819')
    expect(shown).toContain('TomorrowBuy milk9:00AM')
    expect(shown).not.toContain('Overdue')
    expect(shown).toContain('Tap to go today')
    const today = find(root, 'Select Sun, Dec 13').children[0] as View.Element<Msg>
    expect((today.props.style as { backgroundColor: string }).backgroundColor).toBe(m.data.prefs.accent)
  })
  it('adds a task on the selected day and opens an existing one', () => {
    const m = model({ date: '2026-12-15' })
    const add = tap(render(m), 'Add task')
    expect(add).toMatchObject({ quick: true, panel: '', fields: {} })
    expect(add.editor).toMatchObject({ title: '', date: '2026-12-15', time: null, list: 'inbox' })
    expect(press(model(), 'Open Buy milk')).toMatchObject({ editor: milk, quick: false })
  })
  it('swipes between weeks, selects a day, and goes back to today from the title', () => {
    const m = model()
    const strip = elements(render(m)).find((n) => n.handlers.swipeLeft)!
    expect(apply(m, patchOf(strip, 'swipeLeft')).date).toBe('2026-12-20')
    const back = apply(m, patchOf(strip, 'swipeRight'))
    expect(back.date).toBe('2026-12-06')
    expect(back.data.prefs.calendarHint).toBe(true)
    expect(text(back)).not.toContain('Tap to go today')
    expect(press(back, 'Select Thu, Dec 10').date).toBe('2026-12-10')
    expect(press(back, 'Go to today').date).toBe('2026-12-13')
  })
  it('keeps its view, filter and hint in prefs, which survive a save and reload', () => {
    const m = press(press(press(model(), 'Calendar views'), 'Month'), 'Go to today')
    expect(m.tab).toBe('calendar')
    const reloaded = decodeNotebook(JSON.stringify(m.data)).prefs
    expect([reloaded.calendarView, reloaded.calendarHint]).toEqual(['month', true])
  })
  it('lists the rest of the selected week, with overdue work first on today', () => {
    const late = task({ id: 'late', title: 'File taxes', date: '2026-12-10' })
    expect(text(model({}, [milk, late]))).toContain('OverdueFile taxesDec 10')
    const wednesday = text(model({ date: '2026-12-16' }, [milk, late]))
    expect(wednesday).not.toContain('Buy milk')
    expect(wednesday).not.toContain('Overdue')
    expect(wednesday).toContain('No tasks this week')
  })
  it('projects repeats onto later days, without a tick box until they come', () => {
    const water = task({
      id: 'water',
      title: 'Water plants',
      date: '2026-12-13',
      time: '08:00',
      repeat: 'daily',
    })
    const root = render(model({}, [water]))
    expect(View.textOf(root)).toContain('TodayWater plants8:00AMTomorrowWater plants8:00AM')
    expect(elements(root).filter((n) => n.props.testID === 'Complete Water plants').length).toBe(1)
  })
  it('ticks a task off, and hides completed ones when asked', () => {
    const m = model()
    const done = press(m, 'Complete Buy milk')
    expect(find1(done, 'milk').completed).toBe(now)
    expect(text(done)).toContain('Buy milk')
    const options = press(done, 'Calendar options')
    expect(options.panel).toBe('calendar/more')
    const hidden = press(options, 'Hide Completed')
    expect(hidden.data.prefs.calendarCompleted).toBe(false)
    expect(hidden.panel).toBe('')
    expect(text(hidden)).not.toContain('Buy milk')
  })
  it('filters by list or tag, and new tasks land in the filtered list', () => {
    const report = task({
      id: 'report',
      title: 'Send report',
      date: '2026-12-14',
      list: 'work',
      tags: ['q4'],
    })
    const m = press(model({}, [milk, report]), 'Filter calendar')
    expect(m.panel).toBe('calendar/filter')
    const work = press(m, '💼 Work')
    expect(work.data.prefs.calendarFilter).toBe('list:work')
    expect(text(work)).toContain('Send report')
    expect(text(work)).not.toContain('Buy milk')
    expect(tap(render(work), 'Add task').editor).toMatchObject({ list: 'work' })
    const tagged = press(press(work, 'Filter calendar'), 'q4')
    expect(tagged.data.prefs.calendarFilter).toBe('tag:q4')
    expect(tap(render(tagged), 'Add task').editor).toMatchObject({ tags: ['q4'] })
    expect(text(press(press(tagged, 'Filter calendar'), 'All'))).toContain('Buy milk')
  })
  it('switches between week agenda, day, week, month and schedule', () => {
    const m = press(model({ date: '2026-12-14' }), 'Calendar views')
    expect(View.textOf(render(m))).toContain('Week AgendaDayWeekMonthSchedule')
    for (const [label, view] of [
      ['Day', 'day'],
      ['Week', 'week'],
      ['Month', 'month'],
      ['Schedule', 'schedule'],
      ['Week Agenda', 'agenda'],
    ]) {
      const next = press(m, label)
      expect(next.data.prefs.calendarView).toBe(view)
      expect(next.panel).toBe('')
      expect(View.textOf(render(next))).toContain('Buy milk')
    }
  })
  it('shows a day as a timeline: tap an hour to add a task there, swipe for the next day', () => {
    const m = withView('day', { date: '2026-12-14' })
    const root = render(m)
    const block = find(root, 'Open Buy milk')
    expect(block.props.style).toMatchObject({ position: 'absolute', top: 541, height: 58 })
    const add = tap(root, 'New task on Dec 14 at 10:00')
    expect(add).toMatchObject({ quick: true })
    expect(add.editor).toMatchObject({ date: '2026-12-14', time: '10:00' })
    const timeline = elements(root)
      .filter((n) => n.handlers.swipeLeft)
      .find((n) => patchOf(n, 'swipeLeft').date === '2026-12-15')
    expect(timeline).toBeDefined()
    const allDay = render(
      withView('day', { date: '2026-12-14' }, [
        task({ id: 'call', title: 'Call mum', date: '2026-12-14' }),
      ]),
    )
    expect(find(allDay, 'Open Call mum').props.style).not.toMatchObject({ position: 'absolute' })
  })
  it('shows a week as seven timelines; a long press on a day opens it in the day view', () => {
    const root = render(withView('week'))
    expect(View.textOf(root)).toContain('Buy milk')
    expect(find(root, 'New task on Dec 19 at 23:00')).toBeDefined()
    const day = tap(root, 'Select Mon, Dec 14', 'longPress')
    expect(day.date).toBe('2026-12-14')
    expect(day.save?.prefs?.calendarView).toBe('day')
  })
  it('shows a month grid with task titles, swipes by month, and long-presses a day to add', () => {
    const m = withView('month')
    const root = render(m)
    expect(View.textOf(find(root, 'Select Mon, Dec 14'))).toBe('14Buy milk')
    const grid = elements(root).find(
      (n) => n.handlers.swipeLeft && patchOf(n, 'swipeLeft').date === '2027-01-13',
    )
    expect(grid).toBeDefined()
    expect(tap(root, 'Select Fri, Dec 25', 'longPress').editor).toMatchObject({ date: '2026-12-25' })
    expect(text(press(m, 'Select Mon, Dec 14'))).toContain('TomorrowBuy milk')
    const busy = [1, 2, 3].map((i) => task({ id: 'b' + i, title: 'Busy ' + i, date: '2026-12-14' }))
    expect(View.textOf(find(render(withView('month', {}, busy)), 'Select Mon, Dec 14'))).toBe(
      '14Busy 1+2',
    )
  })
  it('shows a schedule of the coming weeks, a day per card', () => {
    const later = task({ id: 'later', title: 'Renew passport', date: '2027-01-20' })
    const shown = text(withView('schedule', {}, [milk, later]))
    expect(shown).toContain('TomorrowBuy milk')
    expect(shown).toContain('Wed, Jan 20, 2027Renew passport')
    expect(text(withView('schedule', {}, []))).toContain('Nothing scheduled')
  })
  it('reschedules from a long press or a swipe: a quick day, any day, a time, or no date', () => {
    // The List view's hold selects instead, so the Schedule view stands in for the other views.
    const m = press(withView('schedule'), 'Open Buy milk', calendar, 'longPress')
    expect(m).toMatchObject({ panel: 'calendar/move', fields: { id: 'milk' } })
    const row = elements(render(model())).find(
      (n) => n.handlers.swipeLeft && patchOf(n, 'swipeLeft').panel === 'editor/schedule',
    )
    expect(row).toBeDefined()
    expect(find1(press(m, 'Today'), 'milk').date).toBe('2026-12-13')
    const moved = press(m, 'Move to Dec 25, 2026')
    expect(find1(moved, 'milk')).toMatchObject({ date: '2026-12-25', time: '09:00' })
    expect(moved.panel).toBe('')
    const nextMonth = press(m, 'Next month')
    expect(View.textOf(render(nextMonth))).toContain('January 2027')
    expect(find1(press(m, 'No Date'), 'milk')).toMatchObject({ date: null, time: null })
    const typed = apply(m, type(render(m), 'Time, like 9:30 or 6pm', '6pm'))
    expect(find1(press(typed, 'Set time'), 'milk').time).toBe('18:00')
    expect(find1(press(m, 'Clear time'), 'milk')).toMatchObject({ date: '2026-12-14', time: null })
    expect(press(m, 'Open task')).toMatchObject({ editor: milk, quick: false, panel: '' })
  })
  it('leaves its sheets to the editor while the editor is open', () => {
    const m = { ...model({ panel: 'calendar/move', fields: { id: 'milk' } }), editor: milk }
    expect(has(render(m), 'Move to Dec 25, 2026')).toBe(false)
  })
})

describe('Eisenhower Matrix', () => {
  const tasks = [
    task({ id: 'q1', title: 'Fix outage', priority: 3 }),
    task({ id: 'q2', title: 'Plan year', priority: 2, date: '2026-12-20' }),
    task({ id: 'q3', title: 'Answer email', priority: 1 }),
    task({ id: 'q4', title: 'Tidy desk' }),
    task({ id: 'done', title: 'Old chore', priority: 3, completed: now }),
  ]
  const m = model({ tab: 'matrix' }, tasks)
  it('sorts open tasks into four quadrants by priority', () => {
    const shown = text(m, matrix)
    expect(shown).toMatch(
      /Urgent & Important.*Fix outage.*Not Urgent & Important.*Plan year.*Urgent & Unimportant.*Answer email.*Not Urgent & Unimportant.*Tidy desk/,
    )
    expect(shown).not.toContain('Old chore')
  })
  it("adds a task with the quadrant's priority, ticks one, and moves one to another quadrant", () => {
    expect(tap(render(m, matrix), 'Add to Urgent & Important')).toMatchObject({
      quick: true,
      editor: { priority: 3, date: null },
    })
    expect(find1(press(m, 'Complete Tidy desk', matrix), 'q4').completed).toBe(now)
    const sheet = press(m, 'Open Tidy desk', matrix, 'longPress')
    expect(sheet.panel).toBe('matrix/move')
    const moved = press(sheet, 'Move to Not Urgent & Important', matrix)
    expect(find1(moved, 'q4').priority).toBe(2)
    expect(moved.panel).toBe('')
    expect(press(m, 'Open Plan year', matrix)).toMatchObject({ quick: false, editor: { id: 'q2' } })
  })
})

describe('Countdown', () => {
  it('creates a countdown from a name, a day and a yearly repeat', () => {
    const m = model({ tab: 'countdown' }, [])
    expect(text(m, countdown)).toContain('No countdowns')
    let next = press(m, 'Add countdown', countdown)
    expect(next).toMatchObject({ panel: 'countdown/edit', fields: {} })
    expect(tap(render(next, countdown), 'Save countdown')).toEqual({})
    next = apply(next, type(render(next, countdown), 'Countdown name', 'Christmas'))
    next = press(next, 'Count down to Dec 25, 2026', countdown)
    next = press(next, 'Icon 🎂', countdown)
    next = press(next, 'Repeat every year', countdown)
    const saved = press(next, 'Save countdown', countdown)
    expect(saved.panel).toBe('')
    expect(saved.data.countdowns).toEqual([
      {
        id: 'countdown-' + now,
        name: 'Christmas',
        date: '2026-12-25',
        icon: '🎂',
        color: '#4772fa',
        yearly: true,
      },
    ])
    expect(text(saved, countdown)).toContain(
      'Christmas' + 'Fri, Dec 25, 2026 · Every year' + '12days left',
    )
    const again = apply(press(saved, 'Add countdown', countdown), { fieldsPatch: { name: 'New Year' } })
    expect(press(again, 'Save countdown', countdown).data.countdowns[1].id).toBe(
      'countdown-' + now + '-1',
    )
  })
  it('orders soonest first, past one-off days last, and edits or deletes one', () => {
    const countdowns: Countdown[] = [
      { id: 'past', name: 'Launch', date: '2026-12-01', icon: '🚀', color: '#f45b61', yearly: false },
      { id: 'trip', name: 'Trip', date: '2027-02-01', icon: '✈️', color: '#35b77f', yearly: false },
      { id: 'today', name: 'Party', date: '2026-12-13', icon: '🎉', color: '#4772fa', yearly: false },
    ]
    const m = model({ tab: 'countdown' }, [])
    const listed = { ...m, data: { ...m.data, countdowns } }
    expect(text(listed, countdown)).toMatch(/Party.*Today.*Trip.*50days left.*Launch.*12days ago/)
    const editing = press(listed, 'Edit Trip', countdown)
    expect(editing).toMatchObject({ panel: 'countdown/edit', fields: { id: 'trip' } })
    expect(
      press(
        apply(editing, { fieldsPatch: { name: 'Ski trip' } }),
        'Save countdown',
        countdown,
      ).data.countdowns.find((c) => c.id === 'trip')?.name,
    ).toBe('Ski trip')
    expect(press(editing, 'Delete countdown', countdown).data.countdowns.map((c) => c.id)).toEqual([
      'past',
      'today',
    ])
  })
})

describe('every screen and sheet', () => {
  const busy = [
    milk,
    task({ id: 'span', title: 'Trip', date: '2026-12-13', endDate: '2026-12-15' }),
    task({ id: 'r', title: 'Run', date: '2026-12-12', time: '07:00', repeat: 'daily' }),
    task({ id: 'n', title: 'Note', date: '2026-12-14', kind: 'note' }),
  ]
  const light = (m: Model): Model => ({
    ...m,
    data: { ...m.data, prefs: { ...m.data.prefs, theme: 'light' } },
  })
  const states: [string, Model, Screen][] = [
    ...['agenda', 'day', 'week', 'month', 'schedule'].flatMap((view): [string, Model, Screen][] => [
      [view, withView(view, {}, busy), calendar],
      [view + ' light', light(withView(view, {}, busy)), calendar],
    ]),
    ...['calendar/views', 'calendar/filter', 'calendar/more'].map(
      (panel) => [panel, model({ panel }), calendar] as [string, Model, Screen],
    ),
    ['calendar/move', model({ panel: 'calendar/move', fields: { id: 'milk' } }), calendar],
    [
      'matrix',
      model({ tab: 'matrix' }, [
        task({ id: 'a', title: 'A', priority: 3 }),
        task({ id: 'b', title: 'B', priority: 3 }),
      ]),
      matrix,
    ],
    ['matrix/move', model({ tab: 'matrix', panel: 'matrix/move', fields: { id: 'milk' } }), matrix],
    [
      'countdown',
      {
        ...model({ tab: 'countdown' }),
        data: {
          ...model().data,
          countdowns: [
            { id: 'a', name: 'A', date: '2027-01-01', icon: '🎉', color: '#4772fa', yearly: false },
            { id: 'b', name: 'B', date: '2027-01-02', icon: '🎁', color: '#4772fa', yearly: true },
          ],
        },
      },
      countdown,
    ],
    ['countdown/edit', model({ tab: 'countdown', panel: 'countdown/edit' }), countdown],
  ]
  // The native host draws only the icons glyphs.ts exports; read it as text, since importing it loads React Native.
  const glyphs = new Set(
    [...readFileSync(new URL('./glyphs.ts', import.meta.url), 'utf8').matchAll(/as (\w+)\s*\}/g)].map(
      (m) => m[1],
    ),
  )
  it.each(states)(
    '%s gives siblings distinct keys and draws only icons the host has',
    (_, m, screen) => {
      for (const node of elements(render(m, screen))) {
        const keys = node.children
          .filter((c): c is View.Element<Msg> => c._tag === 'Element' && c.elementKey !== undefined)
          .map((c) => c.tag + '[' + c.elementKey + ']')
        expect(new Set(keys).size).toBe(keys.length)
        if (node.tag === 'icon')
          expect(glyphs.has(String(node.props.name)), String(node.props.name)).toBe(true)
      }
    },
  )
})

describe('calendar drag and reminder edits', () => {
  function drag(m: Model, dx: number, dy: number) {
    const handler = find(render(m), 'Open Buy milk').handlers.drag as (v: unknown) => Msg
    return apply(m, handler({ dx, dy }).patch)
  }
  it('moves a timed block to the adjacent day and snaps the vertical change to a quarter hour', () => {
    const m = withView('week', { date: milk.date! }, [
      { ...milk, endTime: '09:45', endDate: milk.date! },
    ])
    const next = drag(m, 53, 29)
    expect(find1(next, 'milk')).toMatchObject({
      date: '2026-12-15',
      time: '09:30',
      endDate: '2026-12-15',
      endTime: '10:15',
      reminder: 0,
    })
    expect(next.date).toBe('2026-12-15')
  })
  it('keeps the day fixed and clamps a large vertical drag at midnight', () => {
    const m = withView('day', { date: milk.date! })
    expect(find1(drag(m, 170, -600), 'milk')).toMatchObject({ date: milk.date, time: '00:00' })
  })
  it('switches between 9 AM all-day alerts and on-time alerts when adding and clearing a time', () => {
    const allDay = reschedule([milk], milk.id, milk.date, null)
    expect(allDay[0].reminder).toBe(-540)
    expect(reschedule(allDay, milk.id, milk.date, '08:30')[0].reminder).toBe(0)
    expect(reschedule([{ ...milk, reminder: null }], milk.id, milk.date, null)[0].reminder).toBeNull()
  })
})

it('includes scheduled habits, prevents future check-ins and respects calendar visibility', () => {
  let m = withView('agenda')
  m.data.habits = [
    {
      id: 'water',
      name: 'Drink water',
      icon: '💧',
      color: '#235678',
      goal: 3,
      unit: 'cups',
      section: 'Others',
      days: [],
      logs: {},
      start: '2026-12-13',
    },
  ]
  m = press(m, 'Check in Drink water on 2026-12-13')
  expect(m.data.habits[0].logs).toEqual({ '2026-12-13': 1 })
  expect(has(render(m), 'Check in Drink water on 2026-12-14')).toBe(false)
  for (const view of ['day', 'week', 'month', 'schedule'])
    expect(
      text({ ...m, data: { ...m.data, prefs: { ...m.data.prefs, calendarView: view } } }),
    ).toContain('Drink water')
  m = press(press(m, 'Calendar options'), 'Hide Habits')
  expect(text(m)).not.toContain('Drink water')
  expect(decodeNotebook(JSON.stringify(m.data)).prefs.calendarHabits).toBe(false)
})

it('stops future repeats when the successor is archived and resumes them on restore', () => {
  const first = task({ id: 'first', title: 'First', date: '2026-12-13', repeat: 'daily' })
  const next = {
    ...first,
    id: 'next',
    title: 'Next class',
    date: '2026-12-14',
    list: 'work',
    successorOf: first.id,
  }
  const m = withView('day', { date: '2026-12-15' }, [first, next])
  const work = m.data.lists.find((l) => l.id === 'work')!
  work.archived = true
  expect(text(m)).not.toContain('First')
  expect(text(m)).not.toContain('Next class')
  expect(text({ ...m, date: first.date! })).toContain('First')
  work.archived = false
  expect(text(m)).toContain('Next class')
  expect(text(m)).not.toContain('First')
})
