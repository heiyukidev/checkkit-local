import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply } from './app'
import { fresh, initial } from './initial'
import type { Habit, Model, Msg, Patch } from './model'
import { ui, type Node } from './ui'
import { calendar } from './calendar'

const now = new Date(2026, 11, 13, 12, 0).getTime()
const water: Habit = {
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
}
function model(view: string): Model {
  const data = fresh(now)
  const m = initial(
    {
      ...data,
      onboarded: true,
      habits: [water],
      prefs: { ...data.prefs, calendarView: view, calendarHint: true },
    },
    now,
  )
  return { ...m, tab: 'calendar', date: '2026-12-13' }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const render = (m: Model) => calendar(ui(makeHelper({}, undefined), m))
const elements = (root: Node) =>
  [...View.nodes(root)].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const byId = (root: Node, id: string) => elements(root).find((n) => n.props.testID === id)
const patchOf = (n: View.Element<Msg>, event: string): Patch => (n.handlers[event] as Msg).patch
/** The swipe container around the row whose tap target is `id`, if any. */
const swipeAround = (root: Node, id: string) =>
  elements(root).find((n) => n.props.swipeActions && elements(n).some((k) => k.props.testID === id))
const tray = (wrap: View.Element<Msg>, slot: string) =>
  wrap.children.find((k): k is View.Element<Msg> => k._tag === 'Element' && k.props.slot === slot)!
const ids = (n: View.Element<Msg>) =>
  elements(n)
    .map((k) => k.props.testID)
    .filter((id): id is string => typeof id === 'string' && id.startsWith('Swipe '))

describe('calendar habit row swipes', () => {
  it('reveals labeled Record and Skip on the left and Done on the right of today’s habit row', () => {
    const m = model('agenda')
    const root = render(m)
    const wrap = swipeAround(root, 'Check in Drink water on 2026-12-13')!
    expect(wrap.props.swipeWidths).toEqual({ left: 156, right: 60 })
    expect(ids(tray(wrap, 'swipe-left'))).toEqual([
      'Swipe Record Drink water',
      'Swipe Skip Drink water',
    ])
    expect(ids(tray(wrap, 'swipe-right'))).toEqual(['Swipe Done Drink water'])
    // A full right pull fills the goal; a full left pull opens Record on the Habit tab.
    expect(apply(m, patchOf(wrap, 'swipeRight')).data.habits[0].logs).toEqual({ '2026-12-13': 3 })
    expect(patchOf(wrap, 'swipeLeft')).toMatchObject({
      tab: 'habits',
      panel: 'habits/log/water/2026-12-13',
    })
  })

  it('keeps the check-in and open taps working inside the swipe row', () => {
    const m = model('agenda')
    const root = render(m)
    expect(
      apply(m, patchOf(byId(root, 'Check in Drink water on 2026-12-13')!, 'press')).data.habits[0].logs,
    ).toEqual({
      '2026-12-13': 1,
    })
    expect(patchOf(byId(root, 'Open Drink water on 2026-12-13')!, 'press')).toMatchObject({
      date: '2026-12-13',
    })
  })

  it('refuses to log a future day from a swipe and keeps its tap view-only', () => {
    const m = model('agenda')
    const root = render(m)
    expect(byId(root, 'Check in Drink water on 2026-12-14')).toBeUndefined()
    const wrap = swipeAround(root, 'View Drink water on 2026-12-14')!
    for (const event of ['swipeLeft', 'swipeRight'])
      expect(patchOf(wrap, event)).toHaveProperty('error')
    for (const id of ['Swipe Record Drink water', 'Swipe Skip Drink water', 'Swipe Done Drink water'])
      expect(
        patchOf(
          elements(wrap).find((n) => n.props.testID === id)!,
          'press',
        ),
      ).toHaveProperty('error')
    expect(apply(m, patchOf(wrap, 'swipeRight')).data.habits[0].logs).toEqual({})
  })

  it('leaves the compact day and week chips as plain taps', () => {
    for (const view of ['day', 'week']) {
      const root = render(model(view))
      expect(byId(root, 'View Drink water on 2026-12-13')).toBeDefined()
      expect(swipeAround(root, 'View Drink water on 2026-12-13')).toBeUndefined()
    }
  })
})
