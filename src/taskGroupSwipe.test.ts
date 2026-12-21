import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { withListView } from './listView'
import type { Data, Model } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
const base = (): Data => ({ ...fresh(now), onboarded: true })
const section = (data: Data) => data.lists.find((l) => l.id === 'welcome')!.sections[0]!
const groupId = (data: Data) => JSON.stringify(['welcome', section(data)])

const mount = (data: Data) =>
  TestHost.mount(Checkkit, { initial: { ...initial(data, now), list: 'welcome' } as Model })
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  data: Data,
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(data))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )

const swipe = (root: Root, data: Data, gesture: 'swipeLeft' | 'swipeRight') => {
  Locator.fire(root.get(Locator.testId('Toggle ' + section(data))), gesture)
  return TestHost.settle
}
const closed = (root: Root, data: Data) => root.model()!.collapsed.includes(groupId(data))

describe('Task section header pulls', () => {
  it('collapses on a left pull and expands on a right pull, idempotently, without touching data', () => {
    const data = base()
    return test(data, (root) =>
      Effect.gen(function* () {
        const before = root.model()!.data
        expect(closed(root, data)).toBe(false)
        yield* swipe(root, data, 'swipeLeft')
        expect(closed(root, data)).toBe(true)
        yield* swipe(root, data, 'swipeLeft')
        expect(closed(root, data)).toBe(true)
        expect(root.model()!.collapsed.filter((k) => k === groupId(data))).toHaveLength(1)
        yield* swipe(root, data, 'swipeRight')
        expect(closed(root, data)).toBe(false)
        // A right pull on an open section stays put and never opens the drawer behind it.
        yield* swipe(root, data, 'swipeRight')
        expect(closed(root, data)).toBe(false)
        expect(root.model()!.drawer).toBeFalsy()
        expect(root.model()!.data).toBe(before)
      }),
    )
  })

  it('keeps the tap toggle on the header', () => {
    const data = base()
    return test(data, (root) =>
      Effect.gen(function* () {
        Locator.fire(root.get(Locator.testId('Toggle ' + section(data))), 'press')
        yield* TestHost.settle
        expect(closed(root, data)).toBe(true)
        Locator.fire(root.get(Locator.testId('Toggle ' + section(data))), 'press')
        yield* TestHost.settle
        expect(closed(root, data)).toBe(false)
      }),
    )
  })

  it('leaves Kanban column headers without pulls', () => {
    const data = base()
    data.prefs = withListView(data.prefs, 'welcome', { view: 'kanban' })
    return test(data, (root) =>
      Effect.gen(function* () {
        yield* swipe(root, data, 'swipeLeft')
        expect(closed(root, data)).toBe(false)
      }),
    )
  })
})
