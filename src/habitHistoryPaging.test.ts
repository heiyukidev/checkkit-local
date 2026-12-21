import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import type { Habit, Model } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
const rise: Habit = {
  id: 'rise',
  name: 'Early to rise',
  icon: '☀️',
  color: '#fee068',
  goal: 1,
  unit: 'Count',
  section: 'Morning',
  start: '2026-10-01',
  days: [],
  logs: { '2026-11-20': 1, '2026-12-10': 1 },
}
const home = 'habits/full/detail/rise'
function mount(model: Partial<Model> = {}) {
  const data = fresh(now)
  data.onboarded = true
  data.habits = [rise]
  return TestHost.mount(Checkkit, {
    initial: {
      ...initial(data, now),
      tab: 'habits',
      panel: home,
      fields: { view: 'history' },
      ...model,
    },
  })
}
type TestNode = TestHost.TestNode
type TestElement = TestHost.TestElement
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  model?: Partial<Model>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )

const find = (node: TestNode, match: (n: TestElement) => boolean): TestElement | undefined => {
  if (node._tag !== 'Element') return undefined
  if (match(node)) return node
  for (const child of node.children) {
    const hit = find(child, match)
    if (hit) return hit
  }
  return undefined
}
const grid = (root: Root) => {
  const node = find(root.container, (n) => n.props.pageSwipe === true)
  if (!node) throw new Error('No paging view on the habit month grid')
  return node
}
const month = (root: Root) => root.model()!.fields.month ?? root.model()!.date.slice(0, 7)
const swipe = (root: Root, gesture: 'swipeLeft' | 'swipeRight') => {
  Locator.fire(grid(root), gesture)
  return TestHost.settle
}
const fire = (root: Root, id: string, event: 'press' | 'longPress' = 'press') => {
  Locator.fire(root.get(Locator.testId(id)), event)
  return TestHost.settle
}

describe('Habit history month paging', () => {
  it('pages December → November with a right swipe and back with a left swipe, like the arrows', () =>
    test((root) =>
      Effect.gen(function* () {
        const data = root.model()!.data
        expect(month(root)).toBe('2026-12')
        expect(find(grid(root), (n) => n.props.testID === 'Undo December 10')).toBeDefined()
        yield* swipe(root, 'swipeRight')
        expect(month(root)).toBe('2026-11')
        expect(root.get(Locator.testId('Undo November 20'))).toBeDefined()
        yield* swipe(root, 'swipeLeft')
        expect(month(root)).toBe('2026-12')
        yield* fire(root, 'Previous month')
        expect(month(root)).toBe('2026-11')
        yield* fire(root, 'Next month')
        expect(month(root)).toBe('2026-12')
        expect(root.model()!.data).toBe(data)
        expect(root.model()!.panel).toBe(home)
      }),
    ))

  it('crosses the year boundary in both directions', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          yield* swipe(root, 'swipeLeft')
          expect(month(root)).toBe('2027-01')
          yield* swipe(root, 'swipeRight')
          yield* swipe(root, 'swipeRight')
          expect(month(root)).toBe('2026-11')
        }),
      { fields: { view: 'history', month: '2026-12' } },
    ))

  it('keeps date presses and log holds inside the paging grid', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* swipe(root, 'swipeRight')
        yield* fire(root, 'Check in November 21')
        expect(root.model()!.data.habits[0]!.logs['2026-11-21']).toBe(1)
        expect(month(root)).toBe('2026-11')
        yield* fire(root, 'Undo November 20', 'longPress')
        expect(root.model()!.panel).toBe(home + '/log/rise/2026-11-20')
      }),
    ))

  it('does not page while the actions sheet or a log covers the page', () =>
    test((root) =>
      Effect.gen(function* () {
        expect(grid(root).handlers.swipeLeft).toBeDefined()
        yield* fire(root, 'Habit actions')
        expect(grid(root).handlers.swipeLeft).toBeUndefined()
        expect(grid(root).handlers.swipeRight).toBeUndefined()
      }),
    ))
})
