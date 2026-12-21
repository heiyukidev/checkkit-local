import { Effect } from 'effect'
import { View } from 'effect/ui'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { habitSwipeActions, habitSwipeRow } from './habitSwipes'
import { applyPatch, Checkkit } from './app'
import {
  habitDue,
  habitForm,
  habitFromForm,
  monthStats,
  setLog,
  setSkip,
  streaks,
} from './habits-logic'
import { fresh, initial } from './initial'
import { decodeNotebook } from './notebook'
import { alarms } from './reminders'
import { ui } from './ui'
import { day, type Data, type Habit, type Model } from './model'

const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const now = new Date(2026, 11, 12, 10).getTime() // Saturday, December 12, 2026
const today = '2026-12-12'
const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h',
  name: 'Read',
  icon: '📚',
  color: '#ffb38a',
  goal: 1,
  unit: 'Count',
  section: 'Others',
  start: '2026-11-01',
  days: [],
  logs: {},
  ...over,
})
const water = habit({ id: 'water', name: 'Drink water', goal: 3, unit: 'Cup', logs: { [today]: 1 } })

function notebook(habits: Habit[]) {
  const d = fresh(now)
  d.onboarded = true
  d.habits = habits
  return d
}
const mount = (habits: Habit[], model: Partial<Model>) =>
  TestHost.mount(Checkkit, {
    initial: { ...initial(notebook(habits), now), tab: 'habits', date: today, ...model },
  })
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  habits: Habit[],
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  model: Partial<Model> = {},
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(habits, model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
const swipeRow = (root: Root, name: string) => root.get(Locator.testId('Open ' + name)).parent!.parent!
const fire = (root: Root, id: string, event = 'press') => {
  Locator.fire(root.get(Locator.testId(id)), event)
  return TestHost.settle
}
const stored = (root: Root, id = 'h') => root.model()!.data.habits.find((h) => h.id === id)!

describe('habit row swipe actions', () => {
  it('puts Done behind a right pull and Record and Skip behind a 109pt left rail', () =>
    test([habit()], (root) =>
      Effect.sync(() => {
        const row = swipeRow(root, 'Read')
        expect(row.props?.swipeActions).toBe(true)
        expect(row.props?.swipeWidths).toEqual({ left: 109, right: 60 })
        const [content, right, left] = row.children!
        expect(content.children!.map((n) => n.props?.testID)).toEqual(['Check in Read', 'Open Read'])
        expect(right.props).toMatchObject({ slot: 'swipe-right', primary: 0 })
        expect(left.props).toMatchObject({ slot: 'swipe-left', primary: 0, style: { gap: 4 } })
        expect(right.children!.map((b) => b.props?.testID)).toEqual(['Swipe Done Read'])
        expect(left.children!.map((b) => b.props?.testID)).toEqual([
          'Swipe Record Read',
          'Swipe Skip Read',
        ])
        expect(left.children!.map((b) => b.props?.style)).toMatchObject([
          { width: 44, height: 44, borderRadius: 22, backgroundColor: '#0cce9c' },
          { width: 44, height: 44, borderRadius: 22, backgroundColor: '#4772fa' },
        ])
        // Icon pills only on the Habit tab: no label text beside the icon.
        expect(left.children!.map((b) => b.children!.length)).toEqual([1, 1])
      }),
    ))

  it('fills the goal on a full right pull and undoes it on the next one', () =>
    test([water], (root) =>
      Effect.gen(function* () {
        Locator.fire(swipeRow(root, 'Drink water'), 'swipeRight')
        yield* TestHost.settle
        expect(stored(root, 'water').logs[today]).toBe(3)
        expect(root.get(Locator.testId('Swipe Undo Drink water'))).toBeDefined()
        Locator.fire(swipeRow(root, 'Drink water'), 'swipeRight')
        yield* TestHost.settle
        expect(stored(root, 'water').logs[today]).toBeUndefined()
      }),
    ))

  it('opens the log sheet on a full left pull without committing anything', () =>
    test([water], (root) =>
      Effect.gen(function* () {
        const before = root.model()!.data
        Locator.fire(swipeRow(root, 'Drink water'), 'swipeLeft')
        yield* TestHost.settle
        expect(root.model()!.panel).toBe('habits/log/water/' + today)
        expect(root.model()!.fields).toMatchObject({ amount: '1' })
        expect(root.model()!.data).toBe(before)
        expect(root.get(Locator.testId('Save log'))).toBeDefined()
      }),
    ))

  it('skips a day and takes the skip back, keeping the row and its history', () =>
    test([habit({ logs: { '2026-12-11': 1 } })], (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Swipe Skip Read')
        expect(stored(root).skips).toEqual([today])
        expect(stored(root).logs).toEqual({ '2026-12-11': 1 })
        expect(root.get(Locator.testId('Swipe Unskip Read'))).toBeDefined()
        yield* fire(root, 'Swipe Unskip Read')
        expect(stored(root).skips).toBeUndefined()
        expect(stored(root).logs).toEqual({ '2026-12-11': 1 })
      }),
    ))

  it('refuses to skip a day with progress and keeps the logs', () =>
    test([water], (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Swipe Skip Drink water')
        expect(root.model()!.error).toBe('Undo the check-in before skipping this day.')
        expect(stored(root, 'water')).toEqual(water)
      }),
    ))

  it('commits nothing on a future day', () =>
    test(
      [habit()],
      (root) =>
        Effect.gen(function* () {
          for (const id of ['Swipe Done Read', 'Swipe Record Read', 'Swipe Skip Read']) {
            yield* fire(root, id)
            expect(root.model()!.error).toBe("You can't check in on a day that hasn't come yet.")
            expect(stored(root)).toEqual(habit())
          }
        }),
      { date: '2026-12-13' },
    ))

  it('routes a log prompt through the sheet before Done saves', () =>
    test([habit({ logPrompt: true })], (root) =>
      Effect.gen(function* () {
        Locator.fire(swipeRow(root, 'Read'), 'swipeRight')
        yield* TestHost.settle
        expect(root.model()!.panel).toBe('habits/log/h/' + today)
        expect(stored(root).logs).toEqual({})
        expect(root.model()!.fields).toMatchObject({ amount: '1' })
        yield* fire(root, 'Save log')
        expect(stored(root).logs).toEqual({ [today]: 1 })
      }),
    ))
})

describe('habit swipe actions for Today and Calendar', () => {
  it('sends Record to the Habit tab log sheet and keeps the same commits', () => {
    const h = habit()
    const a = habitSwipeActions([h], h, today, today, 'today')
    expect(a.record).toMatchObject({ tab: 'habits', panel: 'habits/log/h/' + today })
    expect(a.done).toEqual({ save: { habits: [setLog(h, today, 1)] } })
    expect(a.skip).toEqual({ save: { habits: [setSkip(h, today, true)] } })
    expect(habitSwipeActions([h], h, today, today, 'habit').record).not.toHaveProperty('tab')
  })
})

describe('Record from Today', () => {
  it('opens the log sheet on the Habit tab and saves there', () => {
    const h = habit()
    const start = initial(notebook([h]), now)
    const opened = applyPatch(
      { ...start, tab: 'tasks', list: 'today' },
      habitSwipeActions([h], h, today, today, 'today').record,
    )
    return test(
      [h],
      (root) =>
        Effect.gen(function* () {
          expect(root.model()!.tab).toBe('habits')
          yield* fire(root, 'Save log')
          expect(root.model()!.tab).toBe('habits')
          expect(root.model()!.panel).toBe('')
        }),
      { tab: opened.tab, panel: opened.panel, fields: opened.fields, list: 'today' },
    )
  })
})

describe('editing a habit', () => {
  it('keeps its skips', () => {
    const h = setSkip(habit(), '2026-12-11', true)
    const edited = habitFromForm({ ...habitForm(h, today, ''), name: 'Read more' }, h, h.id, today)
    expect(edited).toMatchObject({ name: 'Read more', skips: ['2026-12-11'] })
  })
})

describe('a skipped day', () => {
  const read = habit({ logs: { '2026-12-10': 1, '2026-12-12': 1 }, reminder: '09:00' })
  const skipped = setSkip(read, '2026-12-11', true)

  it('is not due, keeps the streak and leaves the month rate', () => {
    expect(habitDue(skipped, '2026-12-11')).toBe(false)
    expect(streaks(read, today).current).toBe(1)
    expect(streaks(skipped, today).current).toBe(2)
    expect(monthStats(skipped, '2026-12', today)).toMatchObject({ done: 2 })
    expect(monthStats(skipped, '2026-12', today).due).toBe(monthStats(read, '2026-12', today).due - 1)
  })

  it('sends no reminder that day', () => {
    const data = (h: Habit): Data => notebook([{ ...h, logs: {} }])
    const at = new Date(2026, 11, 10, 8).getTime()
    const ids = (h: Habit) => alarms(data(h), at).map((x) => day(x.when))
    expect(ids(read)).toContain('2026-12-11')
    expect(ids(skipped)).not.toContain('2026-12-11')
    expect(ids(skipped)).toContain('2026-12-12')
  })

  it('clears when progress is logged on it', () => {
    expect(setLog(skipped, '2026-12-11', 1).skips).toBeUndefined()
    expect(setLog(skipped, '2026-12-11', 0).skips).toEqual(['2026-12-11'])
  })

  it('round-trips through the notebook and older notebooks still load', () => {
    const d = notebook([skipped])
    expect(decodeNotebook(JSON.stringify(d))).toMatchObject({ habits: [{ skips: ['2026-12-11'] }] })
    expect(decodeNotebook(JSON.stringify(notebook([read])))).toMatchObject({ habits: [read] })
  })
})

describe('archived and out-of-range habits', () => {
  it('keep the plain row', () => {
    const m = initial(notebook([]), now)
    const u = ui(makeHelper({}, undefined), m)
    const row = u.box({})
    for (const h of [
      habit({ archived: true }),
      habit({ start: '2026-12-13' }),
      habit({ end: '2026-12-11' }),
    ])
      for (const variant of ['habit', 'today', 'calendar'] as const)
        expect(habitSwipeRow(u, h, today, row, variant)).toBe(row)
    expect(habitSwipeRow(u, habit(), today, row, 'calendar')).not.toBe(row)
  })
})
