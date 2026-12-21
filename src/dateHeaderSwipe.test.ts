import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, type Data, type Model, type Task } from './model'

// A Wednesday, so the shortcuts and the next month land on distinct days.
const now = new Date(2026, 11, 16, 8).getTime()
const lilies: Task = {
  ...blankTask(now, 'work', '2026-12-16'),
  title: 'Water lilies',
  time: '09:00',
  endDate: '2026-12-16',
  endTime: '09:30',
  reminder: 0,
  repeat: 'weekly',
}
function notebook(): Data {
  const d = fresh(now)
  d.onboarded = true
  d.tasks = [lilies]
  return d
}
function mount(model: Partial<Model>) {
  return TestHost.mount(Checkkit, { initial: { ...initial(notebook(), now), list: 'work', ...model } })
}
type Root = Effect.Success<ReturnType<typeof mount>>
const test = <E>(
  model: Partial<Model>,
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
const tap = (root: Root, id: string) => {
  Locator.fire(root.get(Locator.testId(id)), 'press')
  return TestHost.settle
}
const pullHeader = (root: Root) => {
  Locator.fire(root.get(Locator.testId('Date header')), 'swipeDown')
  return TestHost.settle
}
const saved = (root: Root) => root.model()!.data.tasks.find((t) => t.id === lilies.id)!
/** Changes the date, pages a month, sets a time and a duration: everything Cancel has to put back. */
const edit = (root: Root) =>
  Effect.gen(function* () {
    yield* tap(root, 'Day 2026-12-24')
    yield* tap(root, 'Next month')
    expect(root.model()!.fields['editor.month']).toBe('2027-01')
    yield* tap(root, 'Time')
    yield* tap(root, 'Hour 11')
    yield* tap(root, 'OK')
    expect(root.model()!.panel).toBe('editor/date')
    yield* tap(root, 'Tab Duration')
    yield* tap(root, 'Duration 1h')
    expect(root.model()!.panel).toBe('editor/duration')
  })

describe('date sheet header pull down', () => {
  it('wraps the header bar in a view that takes the pull and keeps Cancel, the tabs and Done tappable', () =>
    test({ editor: lilies, quick: false, panel: 'editor/date' }, (root) =>
      Effect.sync(() => {
        const header = root.get(Locator.testId('Date header'))
        expect(header.tag).toBe('view')
        for (const id of ['Cancel', 'Tab Date', 'Tab Duration', 'Done'])
          expect(root.get(Locator.testId(id))).toBeDefined()
      }),
    ))

  it('dismisses from the detail sheet like Cancel, putting back the saved task', () =>
    test({ editor: lilies, quick: false }, (root) =>
      Effect.gen(function* () {
        yield* tap(root, 'Date')
        expect(root.model()!.panel).toBe('editor/date')
        yield* edit(root)
        expect(saved(root)).toMatchObject({ date: '2026-12-24', time: '11:00', endTime: '12:00' })
        yield* pullHeader(root)
        expect(root.model()).toMatchObject({ panel: '', quick: false })
        expect(root.model()!.fields['editor.month'] ?? '').toBe('')
        expect(saved(root)).toEqual(lilies)
        expect(root.model()!.editor).toEqual(lilies)
      }),
    ))

  it('matches Cancel exactly from the detail sheet', () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const run = (finish: (root: Root) => ReturnType<typeof pullHeader>) =>
          Effect.gen(function* () {
            const root = yield* mount({ editor: lilies, quick: false })
            yield* tap(root, 'Date')
            yield* edit(root)
            yield* finish(root)
            const { panel, editor, fields, data } = root.model()!
            return { panel, editor, fields, tasks: data.tasks }
          })
        const cancelled = yield* run((root) => tap(root, 'Cancel'))
        const pulled = yield* run(pullHeader)
        expect(pulled).toEqual(cancelled)
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    ))

  it('dismisses from quick add like Cancel, putting back the draft and saving nothing', () =>
    test(
      {
        editor: { ...blankTask(now, 'work', '2026-12-16'), title: 'Draft' },
        quick: true,
      },
      (root) =>
        Effect.gen(function* () {
          const draft = root.model()!.editor
          yield* tap(root, 'Date')
          expect(root.model()).toMatchObject({ panel: 'editor/date', quick: true })
          yield* edit(root)
          yield* pullHeader(root)
          expect(root.model()).toMatchObject({ panel: '', quick: true })
          expect(root.model()!.editor).toEqual(draft)
          expect(root.model()!.data.tasks).toEqual([lilies])
        }),
    ))

  it('dismisses from a row swipe back to the list, putting back the live task', () =>
    test({}, (root) =>
      Effect.gen(function* () {
        Locator.fire(root.get(Locator.testId('Open Water lilies')).parent!, 'swipeLeft')
        yield* TestHost.settle
        yield* tap(root, 'Schedule Pick Date')
        expect(root.model()).toMatchObject({ panel: 'editor/date', quick: false })
        yield* edit(root)
        expect(saved(root).date).not.toBe(lilies.date)
        yield* pullHeader(root)
        expect(root.model()).toMatchObject({ editor: null, panel: '' })
        expect(root.model()!.fields).toEqual({})
        expect(saved(root)).toEqual(lilies)
      }),
    ))

  it('still pages the calendar sideways under the header', () =>
    test({ editor: lilies, quick: false, panel: 'editor/date' }, (root) =>
      Effect.gen(function* () {
        const grid = root.get(Locator.testId('Day 2026-12-24')).parent!.parent!
        Locator.fire(grid, 'swipeLeft')
        yield* TestHost.settle
        expect(root.model()!.fields['editor.month']).toBe('2027-01')
        expect(root.model()!.panel).toBe('editor/date')
      }),
    ))
})
