import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply, back } from './app'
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
const elements = (m: Model) =>
  [...View.nodes(calendar(ui(makeHelper({}, undefined), m)))].filter(
    (n): n is View.Element<Msg> => n._tag === 'Element',
  )
const day = (m: Model, id: string) => elements(m).find((n) => n.props.testID === id)!
const fire = (m: Model, id: string, event: string) => {
  const handler = day(m, id).handlers[event]
  if (!handler) throw new Error('No ' + event + ' on ' + id)
  return apply(m, (handler as Msg).patch)
}
const stripFire = (m: Model, event: string) =>
  apply(m, (elements(m).find((n) => n.handlers.swipeLeft)!.handlers[event] as Msg).patch)
const fab = (m: Model) => fire(m, 'Add task', 'press')

describe('List view date strip hold', () => {
  it('opens the same blank quick draft as Add on the held date and leaves the notebook alone', () => {
    const m = model()
    const held = fire(m, 'Select Wed, Dec 16', 'longPress')
    expect(held.quick).toBe(true)
    expect(held.editor).toEqual({ ...fab(m).editor, id: held.editor!.id, date: '2026-12-16' })
    expect(held.editor).toMatchObject({ title: '', time: null, list: 'inbox' })
    expect(held.date).toBe(m.date)
    expect(held.data).toBe(m.data)

    const dismissed = apply(held, back(held)!)
    expect(dismissed.editor).toBeNull()
    expect(dismissed.data).toBe(m.data)
    expect(dismissed.date).toBe(m.date)
  })

  it('keeps taps selecting and holds drafting on every day of the expanded month', () => {
    const open = stripFire(model(), 'swipeDown')
    expect(fire(open, 'Select Tue, Dec 1', 'press').date).toBe('2026-12-01')
    expect(fire(open, 'Select Tue, Dec 1', 'press').editor).toBeNull()
    // A dimmed day of the next month drafts on that day without paging.
    const spill = fire(open, 'Select Sat, Jan 2', 'longPress')
    expect(spill.editor).toMatchObject({ date: '2027-01-02', title: '' })
    expect(spill.date).toBe(open.date)
    expect(spill.data).toBe(open.data)
    // Paging and folding still belong to the strip, not the day.
    expect(stripFire(open, 'swipeLeft').date).toBe('2027-01-13')
    expect(day(open, 'Select Tue, Dec 1').handlers.swipeLeft).toBeUndefined()
    expect(day(open, 'Select Tue, Dec 1').handlers.swipeUp).toBeUndefined()
  })

  it('files the draft under the active list or tag filter', () => {
    const tagged = fire(model({ calendarFilter: 'tag:q4' }), 'Select Thu, Dec 17', 'longPress')
    expect(tagged.editor).toMatchObject({ date: '2026-12-17', tags: ['q4'] })
    const listed = fire(model({ calendarFilter: 'list:work' }), 'Select Fri, Dec 18', 'longPress')
    expect(listed.editor).toMatchObject({ date: '2026-12-18', list: 'work' })
  })
})
