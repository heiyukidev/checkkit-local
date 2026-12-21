import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit, back } from './app'
import { fresh, initial } from './initial'
import { withListView } from './listView'
import { blankTask, day, type Data, type Model } from './model'
import { selectionBack } from './taskSelection'

const now = new Date(2026, 11, 13, 8).getTime()
const lilies = { ...blankTask(now, 'work', day(now)), title: 'Water lilies' }
const apples = { ...blankTask(now + 1, 'work'), title: 'Pick apples' }
const dentist = { ...blankTask(now + 2, 'work'), title: 'Call dentist', completed: now - 1000 }
function notebook(change: (d: Data) => void = () => {}) {
  const d = fresh(now)
  d.onboarded = true
  d.prefs.showCompleted = true
  d.tasks = [lilies, apples, dentist]
  change(d)
  return d
}
const mount = (data = notebook(), model: Partial<Model> = {}) =>
  TestHost.mount(Checkkit, { initial: { ...initial(data, now), list: 'work', ...model } })
type Root = Effect.Success<ReturnType<typeof mount>>
const fire = (root: Root, id: string, event = 'press') => {
  Locator.fire(root.get(Locator.testId(id)), event)
  return TestHost.settle
}
const hold = (root: Root, title: string) => fire(root, 'Open ' + title, 'longPress')
const selection = (root: Root) => (root.model()!.fields.selection || '').split(',').filter(Boolean)
const task = (root: Root, id: string) => root.model()!.data.tasks.find((t) => t.id === id)!
const go = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  data?: Data,
  model?: Partial<Model>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* mount(data, model)
      yield* body(root)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )

describe('task selection', () => {
  it('enters selection from a hold on an open task with a header count and toolbar', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Water lilies')
        const m = root.model()!
        expect(m.panel).toBe('select')
        expect(selection(root)).toEqual([lilies.id])
        expect(m.data.tasks).toEqual(notebook().tasks)
        expect(root.text()).toContain('1 Selected')
        expect(root.all(Locator.testId('Close selection'))).toHaveLength(1)
        for (const id of [
          'Select All',
          'Date selected',
          'Move selected',
          'Trash selected',
          'More for selected',
        ])
          expect(root.all(Locator.testId(id))).toHaveLength(1)
        expect(root.all(Locator.testId('Add task'))).toHaveLength(0)
        expect(root.all(Locator.testId('Swipe Done Water lilies'))).toHaveLength(0)
      }),
    ))

  it('enters selection from a hold on a completed task without reopening it', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Call dentist')
        expect(selection(root)).toEqual([dentist.id])
        expect(task(root, dentist.id).completed).toBe(dentist.completed)
        expect(root.text()).toContain('1 Selected')
      }),
    ))

  it('toggles rows by tap, hold and circle, and Select All flips to Deselect All', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Open Pick apples')
        expect(selection(root)).toEqual([lilies.id, apples.id])
        expect(task(root, apples.id).completed).toBeNull()
        yield* hold(root, 'Pick apples')
        expect(selection(root)).toEqual([lilies.id])
        yield* fire(root, 'Select Pick apples')
        expect(selection(root)).toEqual([lilies.id, apples.id])
        expect(root.model()!.editor).toBeNull()
        yield* fire(root, 'Select All')
        expect(selection(root).sort()).toEqual([lilies.id, apples.id, dentist.id].sort())
        expect(root.text()).toContain('3 Selected')
        yield* fire(root, 'Deselect All')
        expect(selection(root)).toEqual([])
        expect(root.text()).toContain('0 Selected')
        expect(root.get(Locator.testId('Trash selected')).props?.disabled).toBe(true)
        expect(root.model()!.panel).toBe('select')
      }),
    ))

  it('toggles a section independently and leaves collapsed rows out of Select All', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Select section Tasks')
        yield* fire(root, 'Select section Completed')
        yield* fire(root, 'Deselect section Tasks')
        expect(selection(root)).toEqual([dentist.id])
        yield* fire(root, 'Close selection')
        yield* fire(root, 'Toggle Completed')
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Select All')
        expect(selection(root).sort()).toEqual([lilies.id, apples.id].sort())
      }),
    ))

  it('Select All leaves hidden completed tasks out', () =>
    go(
      (root) =>
        Effect.gen(function* () {
          yield* hold(root, 'Water lilies')
          yield* fire(root, 'Select All')
          expect(selection(root).sort()).toEqual([lilies.id, apples.id].sort())
        }),
      notebook((d) => (d.prefs.showCompleted = false)),
    ))

  it('cancels from the back arrow and from Back without changing tasks', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Close selection')
        expect(root.model()!.panel).toBe('')
        expect(root.model()!.data.tasks).toEqual(notebook().tasks)
        expect(root.all(Locator.testId('Add task'))).toHaveLength(1)
        yield* hold(root, 'Water lilies')
        expect(back(root.model()!)).toEqual({ panel: '', fields: {} })
      }),
    ))

  it('trashes the selection from the toolbar and offers Undo', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Open Pick apples')
        yield* fire(root, 'Trash selected')
        const m = root.model()!
        expect(m.panel).toBe('')
        expect(task(root, lilies.id).deleted).toBe(now)
        expect(task(root, apples.id).deleted).toBe(now)
        expect(task(root, dentist.id).deleted).toBeUndefined()
        expect(m.undo?.tasks).toEqual(notebook().tasks)
        yield* fire(root, 'Undo')
        expect(root.model()!.data.tasks).toEqual(notebook().tasks)
      }),
    ))

  it('opens the single-task pickers and options for one selection', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Pick apples')
        yield* fire(root, 'Date selected')
        expect(root.model()!.panel).toBe('editor/schedule')
        expect(root.model()!.editor?.id).toBe(apples.id)
        root.send({ _tag: 'Change', patch: { editor: null, panel: '', fields: {} } })
        yield* TestHost.settle
        yield* hold(root, 'Pick apples')
        yield* fire(root, 'Move selected')
        expect(root.model()!.panel).toBe('editor/list')
        root.send({ _tag: 'Change', patch: { editor: null, panel: '', fields: {} } })
        yield* TestHost.settle
        yield* hold(root, 'Pick apples')
        yield* fire(root, 'More for selected')
        expect(root.model()!.panel).toBe('options')
        yield* fire(root, 'Duplicate')
        expect(root.model()!.data.tasks).toHaveLength(4)
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'More for selected')
        yield* fire(root, "Won't Do")
        expect(task(root, lilies.id).skipped).toBe(true)
      }),
    ))

  it('dates, moves, completes and pins several tasks through selection sheets', () =>
    go(
      (root) =>
        Effect.gen(function* () {
          const select = () =>
            Effect.gen(function* () {
              yield* hold(root, 'Water lilies')
              yield* fire(root, 'Open Pick apples')
            })
          yield* select()
          yield* fire(root, 'Date selected')
          expect(root.model()!.fields.selectMenu).toBe('date')
          expect(selectionBack(root.model()!)).toEqual({ fieldsPatch: { selectMenu: '' } })
          yield* fire(root, 'Tomorrow')
          expect(task(root, lilies.id).date).toBe('2026-12-14')
          expect(task(root, apples.id).date).toBe('2026-12-14')
          expect(root.model()!.panel).toBe('')
          expect(root.model()!.undo).toBeDefined()

          yield* select()
          yield* fire(root, 'Move selected')
          yield* fire(root, 'Dismiss')
          expect(root.model()!.panel).toBe('select')
          expect(selection(root)).toEqual([lilies.id, apples.id])
          yield* fire(root, 'Move selected')
          const inbox = root.model()!.data.lists.find((l) => l.id === 'inbox')!
          yield* fire(root, [inbox.icon, inbox.name].filter(Boolean).join(' '))
          expect(task(root, lilies.id).list).toBe('inbox')
          expect(task(root, apples.id).list).toBe('inbox')
        }),
      notebook(),
    ))

  it('completes and pins several tasks from More', () =>
    go((root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Open Pick apples')
        yield* fire(root, 'More for selected')
        yield* fire(root, 'Pin')
        expect(task(root, lilies.id).pinned).toBe(true)
        expect(task(root, apples.id).pinned).toBe(true)
        yield* hold(root, 'Water lilies')
        yield* fire(root, 'Open Pick apples')
        yield* fire(root, 'More for selected')
        yield* fire(root, 'Done')
        expect(task(root, lilies.id).completed).toBe(now)
        expect(task(root, apples.id).completed).toBe(now)
      }),
    ))

  it('selects a held Kanban card', () =>
    go(
      (root) =>
        Effect.gen(function* () {
          yield* hold(root, 'Water lilies')
          expect(selection(root)).toEqual([lilies.id])
          expect(root.text()).toContain('1 Selected')
        }),
      notebook((d) => (d.prefs = withListView(d.prefs, 'work', { view: 'kanban' }))),
    ))

  it('still reorders a held row that is dragged', () =>
    go((root) =>
      Effect.gen(function* () {
        const open = root.get(Locator.testId('Open Water lilies'))
        Locator.fire(open, 'drag', { dx: 0, dy: 44 })
        yield* TestHost.settle
        expect(root.model()!.panel).toBe('')
        const order = root.model()!.data.tasks.map((t) => t.id)
        expect(order.indexOf(apples.id)).toBeLessThan(order.indexOf(lilies.id))
      }),
    ))
})
