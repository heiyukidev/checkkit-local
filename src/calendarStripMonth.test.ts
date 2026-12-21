import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply } from './app'
import { fresh, initial } from './initial'
import type { Model, Msg } from './model'
import { ui } from './ui'
import { calendar } from './calendar'

// Sunday 13 December 2026, the reference capture.
const now = new Date(2026, 11, 13, 12, 0).getTime()
function model(prefs: Record<string, unknown> = {}, over: Partial<Model> = {}): Model {
  const data = fresh(now)
  const m = initial(
    { ...data, onboarded: true, prefs: { ...data.prefs, calendarHint: true, ...prefs } },
    now,
  )
  return { ...m, tab: 'calendar', ...over }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const render = (m: Model) => calendar(ui(makeHelper({}, undefined), m))
const elements = (m: Model) =>
  [...View.nodes(render(m))].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const strip = (m: Model) => elements(m).find((n) => n.handlers.swipeLeft)!
const fire = (m: Model, event: string) => {
  const handler = strip(m).handlers[event]
  if (!handler) throw new Error('No ' + event)
  return apply(m, (handler as Msg).patch)
}
const days = (m: Model) =>
  elements(m)
    .map((n) => n.props.testID)
    .filter((id): id is string => typeof id === 'string' && id.startsWith('Select '))
const opacity = (m: Model, id: string) =>
  (elements(m).find((n) => n.props.testID === id)!.props.style as { opacity: number }).opacity

describe('List view date strip', () => {
  it('offers the same expansion and collapse from the weekday labels', () => {
    const tap = (m: Model, id: string) =>
      apply(m, (elements(m).find((n) => n.props.testID === id)!.handlers.press as Msg).patch)
    const m = model()
    const open = tap(m, 'Expand month')
    expect(open).toEqual(fire(m, 'swipeDown'))
    expect(tap(open, 'Collapse month')).toEqual(fire(open, 'swipeUp'))
  })
  it('pulls down into the month, pages months, selects a day and pulls back up to the week', () => {
    const m = model()
    expect(strip(m).handlers.swipeUp).toBeUndefined()
    expect(days(m)).toHaveLength(7)

    const open = fire(m, 'swipeDown')
    expect(open.data).toBe(m.data)
    expect(open.date).toBe(m.date)
    // December 2026 from Sunday: Nov 29 to Jan 2, five weeks.
    expect(days(open)).toHaveLength(35)
    expect(days(open)[0]).toBe('Select Sun, Nov 29')
    expect(days(open)[34]).toBe('Select Sat, Jan 2')
    expect(View.textOf(render(open))).toContain('SunMonTueWedThuFriSat29301234')
    expect(opacity(open, 'Select Sun, Nov 29')).toBe(0.35)
    expect(opacity(open, 'Select Tue, Dec 1')).toBe(1)
    expect(strip(open).handlers.swipeDown).toBeUndefined()

    const next = fire(open, 'swipeLeft')
    expect(next.date).toBe('2027-01-13')
    expect(days(next)).toHaveLength(42)
    const back = fire(fire(next, 'swipeRight'), 'swipeRight')
    expect(back.date).toBe('2026-11-13')

    const picked = apply(
      back,
      (elements(back).find((n) => n.props.testID === 'Select Fri, Nov 20')!.handlers.press as Msg)
        .patch,
    )
    expect(picked.date).toBe('2026-11-20')
    expect(picked.data).toBe(m.data)
    expect(days(picked)).toHaveLength(35)
    const circle = elements(picked).find((n) => n.props.testID === 'Select Fri, Nov 20')!
      .children[0] as View.Element<Msg>
    expect((circle.props.style as { backgroundColor: string }).backgroundColor).toBe(
      m.data.prefs.accent,
    )

    const closed = fire(picked, 'swipeUp')
    expect(days(closed)).toEqual([
      'Select Sun, Nov 15',
      'Select Mon, Nov 16',
      'Select Tue, Nov 17',
      'Select Wed, Nov 18',
      'Select Thu, Nov 19',
      'Select Fri, Nov 20',
      'Select Sat, Nov 21',
    ])
    expect(fire(closed, 'swipeLeft').date).toBe('2026-11-27')
  })
  it('follows the week start and stays a week strip outside the List view', () => {
    const monday = fire(model({ weekStart: 1 }), 'swipeDown')
    expect(days(monday)[0]).toBe('Select Mon, Nov 30')
    expect(days(monday)).toHaveLength(35)

    const day = model({ calendarView: 'day' }, { fields: { stripMonth: '1' } })
    expect(strip(day).handlers.swipeDown).toBeUndefined()
    expect(strip(day).handlers.swipeUp).toBeUndefined()
    expect(days(day)).toHaveLength(7)
  })
})
