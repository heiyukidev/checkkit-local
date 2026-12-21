import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { habitDone } from './habits-logic'
import { fresh, initial } from './initial'
import { day, type Data, type Habit, type Model } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
const today = day(now)
const water: Habit = {
  id: 'h-water',
  name: 'Drink water',
  icon: 'Droplet',
  color: '#4772fa',
  goal: 1,
  unit: 'Count',
  section: 'Morning',
  start: today,
  days: [0, 1, 2, 3, 4, 5, 6],
  logs: {},
}
function notebook(): Data {
  const d = fresh(now)
  d.onboarded = true
  d.habits = [water]
  d.prefs.showHabit = true
  return d
}
function mount(model: Partial<Model> = {}) {
  return TestHost.mount(Checkkit, { initial: { ...initial(notebook(), now), list: 'today', ...model } })
}
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount())
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
const row = (root: Root) => root.get(Locator.testId('View ' + water.name))
const swipeRow = (root: Root) => row(root).parent!
const habit = (root: Root) => root.model()!.data.habits.find((h) => h.id === water.id)!

describe('Today habit row swipe', () => {
  it('wraps the Today habit row in swipe actions with both trays', () =>
    test((root) =>
      Effect.sync(() => {
        const wrapper = swipeRow(root)
        expect(wrapper.props?.swipeActions).toBe(true)
        const slots = wrapper.children!.map((c) => c.props?.slot).filter(Boolean)
        expect(slots).toEqual(expect.arrayContaining(['swipe-right', 'swipe-left']))
        const done = root.get(Locator.testId('Swipe Done ' + water.name))
        expect(done.props?.style).toMatchObject({ backgroundColor: '#0cce9c' })
        root.get(Locator.testId('Swipe Record ' + water.name))
        root.get(Locator.testId('Swipe Skip ' + water.name))
      }),
    ))

  it('keeps an ordinary tap opening the habit page', () =>
    test((root) =>
      Effect.gen(function* () {
        Locator.fire(row(root), 'press')
        yield* TestHost.settle
        expect(root.model()!.tab).toBe('habits')
        expect(root.model()!.panel).toBe('habits/full/detail/' + water.id)
        expect(habitDone(habit(root), today)).toBe(false)
      }),
    ))

  it('checks the habit in for today on a full right swipe', () =>
    test((root) =>
      Effect.gen(function* () {
        expect(habitDone(habit(root), today)).toBe(false)
        Locator.fire(swipeRow(root), 'swipeRight')
        yield* TestHost.settle
        expect(habitDone(habit(root), today)).toBe(true)
        expect(root.model()!.tab).not.toBe('habits')
      }),
    ))
})
