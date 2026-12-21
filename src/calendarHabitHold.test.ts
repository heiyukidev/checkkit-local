import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply } from './app'
import { fresh, initial } from './initial'
import type { Habit, Model, Msg } from './model'
import { ui } from './ui'
import { calendar } from './calendar'

// Sunday 13 December 2026.
const now = new Date(2026, 11, 13, 12, 0).getTime()
const water: Habit = {
  id: 'water',
  name: 'Drink water',
  icon: '🥛',
  color: '#80f3cd',
  goal: 3,
  unit: 'Cup',
  section: 'Others',
  start: '2026-11-01',
  days: [],
  logs: { '2026-12-13': 1 },
}
function model(): Model {
  const data = fresh(now)
  const m = initial(
    { ...data, onboarded: true, habits: [water], prefs: { ...data.prefs, calendarHint: true } },
    now,
  )
  return { ...m, tab: 'calendar' }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const elements = (m: Model) =>
  [...View.nodes(calendar(ui(makeHelper({}, undefined), m)))].filter(
    (n): n is View.Element<Msg> => n._tag === 'Element',
  )
const fire = (m: Model, id: string, event: string) => {
  const node = elements(m).find((n) => n.props.testID === id)
  const handler = node?.handlers[event]
  if (!handler) throw new Error('No ' + event + ' on ' + id)
  return apply(m, (handler as Msg).patch)
}

describe('Calendar habit row hold', () => {
  for (const date of ['2026-12-13', '2026-12-15']) {
    it('opens the habit detail on the shown day like a tap, without logging, on ' + date, () => {
      const m = model()
      const label = 'Open Drink water on ' + date
      const held = fire(m, label, 'longPress')
      expect(held).toEqual(fire(m, label, 'press'))
      expect(held).toMatchObject({ tab: 'habits', panel: 'habits/full/detail/water', date })
      expect(held.data).toBe(m.data)
    })
  }

  it('keeps the check-in circle logging today', () => {
    const m = model()
    const checked = fire(m, 'Check in Drink water on 2026-12-13', 'press')
    expect(checked.data.habits[0]!.logs['2026-12-13']).toBe(2)
    expect(checked.tab).toBe('calendar')
  })
})
