import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, change, type Data, type Task } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
const base = { ...blankTask(now, 'work'), title: 'Water lilies' }
function notebook(task: Task) {
  const d = fresh(now)
  d.onboarded = true
  d.tasks = [task]
  return d
}
const mount = (data: Data) =>
  TestHost.mount(Checkkit, { initial: { ...initial(data, now), list: 'work' } })
type Root = Effect.Success<ReturnType<typeof mount>>
const run = <E>(
  data: Data,
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(data))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
const button = (root: Root, label: string) => {
  const b = root.get(Locator.testId('Swipe ' + label + ' Water lilies'))
  const style = b.props?.style as { backgroundColor?: string } | undefined
  return { color: style?.backgroundColor, icon: b.children![0].props! }
}
const task = (root: Root) => root.model()!.data.tasks[0]

describe('completed task Reopen swipe action', () => {
  it('shows a yellow pill with a white clockwise arrow and reopens the task', () =>
    run(notebook({ ...base, completed: now }), (root) =>
      Effect.gen(function* () {
        expect(button(root, 'Reopen')).toMatchObject({
          color: '#ffb000',
          icon: { name: 'RotateCw', color: 'white' },
        })
        expect(button(root, 'Pin')).toMatchObject({
          color: '#ffb000',
          icon: { name: 'ArrowUpToLine', color: 'white' },
        })
        Locator.fire(root.get(Locator.testId('Swipe Reopen Water lilies')), 'press')
        yield* TestHost.settle
        expect(task(root).completed).toBeNull()
        expect(button(root, 'Done')).toMatchObject({
          color: '#0cce9c',
          icon: { name: 'Check', color: 'white' },
        })
      }),
    ))

  it('keeps Unpin unchanged beside Reopen on a pinned completed task', () =>
    run(notebook({ ...base, completed: now, pinned: true }), (root) =>
      Effect.sync(() => {
        expect(button(root, 'Reopen').icon.name).toBe('RotateCw')
        expect(button(root, 'Unpin')).toMatchObject({
          color: '#ffb000',
          icon: { name: 'PinOff', color: 'white' },
        })
      }),
    ))

  it('shows no swipe actions on a deleted completed task in Trash', () =>
    run(notebook({ ...base, completed: now, deleted: now }), (root) =>
      Effect.gen(function* () {
        root.send(change({ list: 'trash' }))
        yield* TestHost.settle
        expect(root.all(Locator.testId('Open Water lilies'))).toHaveLength(1)
        expect(root.all(Locator.testId('Swipe Reopen Water lilies'))).toHaveLength(0)
      }),
    ))
})
