import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply, back } from './app'
import { fresh, initial } from './initial'
import { blankTask, type Model, type Msg, type Task } from './model'
import { decodeNotebook } from './notebook'
import { ui, type Node } from './ui'
import { calendar } from './calendar'
import { calendarShortcuts } from './calendarShortcuts'

// Sunday 13 December 2026, weeks start on Sunday, "Buy milk" tomorrow at 9:00.
const now = new Date(2026, 11, 13, 12, 0).getTime()
const milk: Task = {
  ...blankTask(now),
  id: 'milk',
  title: 'Buy milk',
  date: '2026-12-14',
  time: '09:00',
}
function model(over: Partial<Model> = {}, prefs: Record<string, unknown> = {}): Model {
  const data = fresh(now)
  const m = initial(
    {
      ...data,
      onboarded: true,
      tasks: [...data.tasks, milk],
      prefs: { ...data.prefs, calendarHint: true, ...prefs },
    },
    now,
  )
  return { ...m, width: 400, ...over }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const render = (m: Model, screen = calendarShortcuts) => screen(ui(makeHelper({}, undefined), m))
const elements = (root: Node) =>
  [...View.nodes(root)].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const find = (root: Node, id: string) => {
  const node = elements(root).find((n) => n.props.testID === id)
  if (!node) throw new Error(`No "${id}"`)
  return node
}
const has = (root: Node, id: string) => elements(root).some((n) => n.props.testID === id)
const pick = (m: Model, id: string) => apply(m, (find(render(m), id).handlers.press as Msg).patch)
const card = (root: Node) =>
  elements(root).find((n) => (n.props.style as { width?: number } | undefined)?.width === 196)!

describe('calendar tab hold menu', () => {
  it('lists the six layouts in the reference order and ticks the current one', () => {
    const m = model({ tab: 'tasks', panel: 'tab/calendar' }, { calendarView: 'week' })
    const root = render(m)
    expect(View.textOf(root)).toBe('ListYearMonthWeek3 DayDay')
    const ticked = ['List', 'Year', 'Month', 'Week', '3 Day', 'Day'].filter((label) =>
      elements(find(root, label)).some((n) => n.props.name === 'Check'),
    )
    expect(ticked).toEqual(['Week'])
    expect(card(root).props.style).toMatchObject({ width: 196, paddingVertical: 10, bottom: 64 })
    expect(find(root, 'List').props.style).toMatchObject({ height: 40 })
  })

  it('sits above the Calendar tab and stays on screen at either end of the bar', () => {
    const tabs = model().data.prefs.tabs
    const middle = tabs.indexOf('calendar')
    const left = (m: Model) => (card(render(m)).props.style as { left: number }).left
    expect(left(model())).toBeCloseTo((400 / tabs.length) * middle)
    expect(left(model({}, { tabs: ['calendar', 'tasks', 'focus', 'habits', 'settings'] }))).toBe(16)
    expect(left(model({}, { tabs: ['tasks', 'focus', 'habits', 'settings', 'calendar'] }))).toBe(
      400 - 196 - 16,
    )
  })

  it('opens the calendar in the picked layout from another tab and keeps the choice after reload', () => {
    const from = model({ tab: 'tasks', panel: 'tab/calendar', date: '2026-12-20' })
    for (const [label, view] of [
      ['List', 'agenda'],
      ['Year', 'year'],
      ['Month', 'month'],
      ['Week', 'week'],
      ['3 Day', 'threeDay'],
      ['Day', 'day'],
    ]) {
      const next = pick(from, label)
      expect([next.tab, next.panel, next.date, next.data.prefs.calendarView]).toEqual([
        'calendar',
        '',
        '2026-12-13',
        view,
      ])
      expect(decodeNotebook(JSON.stringify(next.data)).prefs.calendarView).toBe(view)
      // The calendar renders the choice, and the menu now ticks it.
      expect(elements(find(render(next), label)).some((n) => n.props.name === 'Check')).toBe(true)
      expect(View.textOf(render(next, calendar))).not.toContain('ListYearMonth')
    }
  })

  it('dismisses on an outside tap or the system back without changing the layout', () => {
    const m = model({ tab: 'tasks', panel: 'tab/calendar' }, { calendarView: 'month' })
    const dismissed = pick(m, 'Dismiss Calendar shortcuts')
    expect([dismissed.panel, dismissed.tab, dismissed.data.prefs.calendarView]).toEqual([
      '',
      'tasks',
      'month',
    ])
    const closed = apply(m, back(m)!)
    expect(closed.panel).toBe('')
  })

  it('never shows together with the in-calendar views sheet', () => {
    const m = model({ tab: 'calendar', panel: 'tab/calendar' })
    expect(has(render(m, calendar), 'Week Agenda')).toBe(false)
  })
})

describe('year and three-day layouts', () => {
  it('shows a year of months; tapping one opens it in the month layout', () => {
    const m = model({ tab: 'calendar', date: '2026-12-14' }, { calendarView: 'year' })
    const root = render(m, calendar)
    const months = elements(root).filter((n) => String(n.props.testID).startsWith('Open '))
    expect(months.map((n) => n.props.testID)).toHaveLength(12)
    expect(View.textOf(root)).toContain('2026January')
    const keep = apply(m, (find(root, 'Open December 2026').handlers.press as Msg).patch)
    expect([keep.data.prefs.calendarView, keep.date]).toEqual(['month', '2026-12-14'])
    expect(View.textOf(render(keep, calendar))).toContain('Buy milk')
    const march = apply(m, (find(root, 'Open March 2026').handlers.press as Msg).patch)
    expect(march.date).toBe('2026-03-01')
    const swipe = elements(root).find((n) => n.handlers.swipeLeft)!
    expect((swipe.handlers.swipeLeft as Msg).patch.date).toBe('2027-12-14')
    expect((swipe.handlers.swipeRight as Msg).patch.date).toBe('2025-12-14')
  })

  it('shows three day timelines from the selected day and pages by three days', () => {
    const m = model({ tab: 'calendar', date: '2026-12-13' }, { calendarView: 'threeDay' })
    const root = render(m, calendar)
    expect(View.textOf(root)).toContain('Buy milk')
    expect(has(root, 'Select Sun, Dec 13')).toBe(true)
    expect(has(root, 'Select Tue, Dec 15')).toBe(true)
    expect(has(root, 'Select Wed, Dec 16')).toBe(false)
    expect(has(root, 'New task on Dec 15 at 23:00')).toBe(true)
    const swipes = elements(root).filter((n) => n.handlers.swipeLeft)
    expect(swipes.map((n) => (n.handlers.swipeLeft as Msg).patch.date)).toContain('2026-12-16')
    expect(swipes.map((n) => (n.handlers.swipeRight as Msg).patch.date)).toContain('2026-12-10')
  })
})
