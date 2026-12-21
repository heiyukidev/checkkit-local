import { describe, expect, it } from 'vitest'
import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, change, day, type Data } from './model'

// Saturday 12 December 2026, 23:59 local time; the pull happens just after midnight.
const now = new Date(2026, 11, 12, 23, 59).getTime()
const later = new Date(2026, 11, 13, 0, 1).getTime()
const notebook = (tasks: Data['tasks']): Data => {
  const data = fresh(now)
  return { ...data, onboarded: true, tasks }
}
const sunday = { ...blankTask(now, 'inbox', '2026-12-13'), id: 'sun', title: 'Water plants' }
const open = (data: Data) => TestHost.mount(Checkkit, { initial: initial(data, now) })
type Root = Effect.Success<ReturnType<typeof open>>
function run(data: Data, test: (root: Root) => typeof TestHost.settle) {
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* test(yield* open(data))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
}
type TestElement = TestHost.TestElement
const elements = (node: TestHost.TestNode): TestElement[] =>
  node._tag === 'Element' ? [node, ...node.children.flatMap(elements)] : []
const list = (root: Root) => elements(root.container).find((e) => e.props.testID === 'Task list')
const has = (root: Root, id: string) => root.query(Locator.testId(id)) !== undefined
const pull = (root: Root, value: unknown = later) => {
  Locator.fire(root.get(Locator.testId('Task list')), 'refresh', value)
  return TestHost.settle
}
const goToday = (root: Root) =>
  Effect.gen(function* () {
    root.send(change({ list: 'today' }))
    yield* TestHost.settle
  })

describe('task list pull to refresh', () => {
  it('re-reads the clock so a task due on the new day joins Today, keeping the notebook', () =>
    run(notebook([sunday]), (root) =>
      Effect.gen(function* () {
        yield* goToday(root)
        expect(has(root, 'Open Water plants')).toBe(false)
        const before = root.model()!.data
        yield* pull(root)
        const m = root.model()!
        expect(m.now).toBe(later)
        expect(day(m.now)).toBe('2026-12-13')
        expect(m.data).toBe(before)
        expect(has(root, 'Open Water plants')).toBe(true)
      }),
    ))

  it('labels the spinner and offers the pull on an empty list too', () =>
    run(notebook([]), (root) =>
      Effect.gen(function* () {
        yield* goToday(root)
        const scroll = list(root)!
        expect(scroll.tag).toBe('scroll')
        expect(scroll.props.refreshLabel).toBe('Refresh tasks')
        expect(scroll.props.horizontal).toBeFalsy()
        yield* pull(root)
        expect(root.model()!.now).toBe(later)
      }),
    ))

  it('keeps an open draft and the panel state', () =>
    run(notebook([sunday]), (root) =>
      Effect.gen(function* () {
        const draft = { ...blankTask(now, 'inbox'), id: 'draft', title: 'Half typed' }
        root.send(change({ editor: draft, quick: true }))
        yield* TestHost.settle
        yield* pull(root)
        const m = root.model()!
        expect(m.editor).toEqual(draft)
        expect(m.quick).toBe(true)
        expect(m.now).toBe(later)
      }),
    ))

  it('ignores a pull without a finite clock', () =>
    run(notebook([sunday]), (root) =>
      Effect.gen(function* () {
        const before = root.model()!
        yield* pull(root, 'soon')
        expect(root.model()!.now).toBe(before.now)
      }),
    ))

  it('leaves Kanban without the pull', () =>
    run(notebook([sunday]), (root) =>
      Effect.gen(function* () {
        Locator.fire(root.get(Locator.testId('List options')), 'press')
        yield* TestHost.settle
        Locator.fire(root.get(Locator.testId('View')), 'press')
        yield* TestHost.settle
        Locator.fire(root.get(Locator.testId('Kanban')), 'press')
        yield* TestHost.settle
        expect(list(root)).toBeUndefined()
        expect(elements(root.container).some((e) => e.tag === 'scroll' && e.props.horizontal)).toBe(
          true,
        )
      }),
    ))
})
