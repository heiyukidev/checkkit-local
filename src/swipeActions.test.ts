import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { withListView } from './listView'
import { blankTask, change, day, type Data, type Model } from './model'

const now = new Date(2026, 11, 13, 8).getTime()
const lilies = {
  ...blankTask(now, 'work', day(now)),
  title: 'Water lilies',
  notes: 'Use the green can',
  priority: 2 as const,
  tags: ['garden'],
}
const apples = { ...blankTask(now + 1, 'work'), title: 'Pick apples' }
function notebook(change: (d: Data) => void = () => {}) {
  const d = fresh(now)
  d.onboarded = true
  d.tasks = [lilies, apples]
  change(d)
  return d
}
function mount(data: Data, model: Partial<Model> = {}) {
  return TestHost.mount(Checkkit, { initial: { ...initial(data, now), list: 'work', ...model } })
}
type Root = Effect.Success<ReturnType<typeof mount>>
const tap = (root: Root, id: string) => {
  Locator.fire(root.get(Locator.testId(id)), 'press')
  return TestHost.settle
}
const swipe = (root: Root, title: string, gesture: 'swipeLeft' | 'swipeRight') => {
  Locator.fire(root.get(Locator.testId('Open ' + title)).parent!, gesture)
  return TestHost.settle
}
const task = (root: Root, id = lilies.id) => root.model()!.data.tasks.find((t) => t.id === id)!
const test = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  data = notebook(),
  model?: Partial<Model>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(data, model))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )

describe('task row swipe actions', () => {
  it('puts Done and Pin, then Move, Delete and Date, behind a live row', () =>
    test((root) =>
      Effect.sync(() => {
        const row = root.get(Locator.testId('Open Water lilies')).parent!
        expect(row.props?.swipeActions).toBe(true)
        const [right, left] = row.children!.slice(-2)
        const ids = (tray: typeof right) => tray.children!.map((b) => b.props?.testID)
        expect(right.props?.slot).toBe('swipe-right')
        expect(left.props?.slot).toBe('swipe-left')
        expect(right.props?.style).toMatchObject({ flex: 1, flexDirection: 'row' })
        expect(ids(right)).toEqual(['Swipe Done Water lilies', 'Swipe Pin Water lilies'])
        expect(left.props?.style).toMatchObject({ flex: 1, flexDirection: 'row' })
        expect(ids(left)).toEqual([
          'Swipe Move Water lilies',
          'Swipe Delete Water lilies',
          'Swipe Date Water lilies',
        ])
        expect(left.props?.style).toMatchObject({ gap: 4, paddingHorizontal: 8 })
        expect(left.children!.map((button) => button.props?.style)).toMatchObject(
          ['#4772fa', '#e03131', '#ff9316'].map((backgroundColor) => ({
            backgroundColor,
            borderRadius: 18,
            height: 36,
            flexDirection: 'row',
          })),
        )
        expect(row.children!.slice(0, -2).map((n) => n.props?.testID)).toEqual([
          'Complete Water lilies',
          'Open Water lilies',
        ])
      }),
    ))

  it('completes the whole task on a full right swipe or Done, and reopens it', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* swipe(root, 'Water lilies', 'swipeRight')
        expect(task(root).completed).toBe(now)
        yield* tap(root, 'Swipe Reopen Water lilies')
        expect(task(root).completed).toBeNull()
        yield* tap(root, 'Swipe Done Water lilies')
        expect(task(root).completed).toBe(now)
      }),
    ))

  it('pins and unpins a task', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* tap(root, 'Swipe Pin Water lilies')
        expect(task(root)).toEqual({ ...lilies, pinned: true })
        yield* tap(root, 'Swipe Unpin Water lilies')
        expect(task(root)).toEqual({ ...lilies, pinned: false })
      }),
    ))

  it('moves a task to Trash, where it can be restored, and Undo brings it back', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* tap(root, 'Swipe Delete Water lilies')
        expect(task(root).deleted).toBe(now)
        expect(root.all(Locator.testId('Open Water lilies'))).toHaveLength(0)
        yield* tap(root, 'Undo')
        expect(task(root)).toEqual(lilies)
        yield* tap(root, 'Swipe Delete Water lilies')
        root.send(change({ list: 'trash' }))
        yield* TestHost.settle
        yield* tap(root, 'Open Water lilies')
        yield* tap(root, 'Restore')
        expect(task(root)).toEqual(lilies)
      }),
    ))

  it('moves a task to the list picked, and back to the list on the same pick', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* tap(root, 'Swipe Move Water lilies')
        expect(root.model()!.panel).toBe('editor/list')
        yield* tap(root, 'List work')
        expect(root.model()).toMatchObject({ editor: null, panel: '' })
        expect(task(root)).toEqual(lilies)
        yield* tap(root, 'Swipe Move Water lilies')
        yield* tap(root, 'List personal')
        expect(root.model()).toMatchObject({ editor: null, panel: '' })
        expect(task(root)).toEqual({ ...lilies, list: 'personal', parent: undefined })
      }),
    ))

  for (const open of ['swipe', 'Date'] as const)
    it(`reschedules from ${open === 'swipe' ? 'a full left swipe' : 'Date'}, saving or cancelling back to the list`, () =>
      test((root) =>
        Effect.gen(function* () {
          const reschedule = () =>
            Effect.gen(function* () {
              if (open === 'swipe') yield* swipe(root, 'Water lilies', 'swipeLeft')
              else yield* tap(root, 'Swipe Date Water lilies')
              yield* tap(root, 'Schedule Pick Date')
            })
          yield* reschedule()
          expect(root.model()).toMatchObject({ panel: 'editor/date', quick: false })
          yield* tap(root, 'Day 2026-12-20')
          yield* tap(root, 'Done')
          expect(root.model()).toMatchObject({ editor: null, panel: '' })
          expect(task(root)).toEqual({ ...lilies, date: '2026-12-20' })

          yield* reschedule()
          yield* tap(root, 'Day 2026-12-24')
          expect(task(root).date).toBe('2026-12-24')
          yield* tap(root, 'Cancel')
          expect(root.model()).toMatchObject({ editor: null, panel: '' })
          expect(task(root)).toEqual({ ...lilies, date: '2026-12-20' })

          yield* reschedule()
          yield* tap(root, 'Day 2026-12-22')
          yield* tap(root, 'Time')
          yield* tap(root, 'Back')
          expect(root.model()!.panel).toBe('editor/date')
          yield* tap(root, 'Done')
          expect(root.model()).toMatchObject({ editor: null, panel: '' })
          expect(task(root)).toEqual({ ...lilies, date: '2026-12-22' })
        }),
      ))

  it('keeps time, reminder, repeat and checklist through a reschedule, and moves subtasks along', () => {
    const series = {
      ...lilies,
      time: '10:00',
      endTime: '10:30',
      endDate: lilies.date!,
      reminder: 0,
      repeat: 'daily' as const,
      checks: [{ id: 'c1', title: 'Fill can', done: false }],
    }
    const step = { ...blankTask(now + 2, 'work'), title: 'Fetch can', parent: lilies.id }
    return test(
      (root) =>
        Effect.gen(function* () {
          yield* tap(root, 'Swipe Date Water lilies')
          yield* tap(root, 'Schedule Pick Date')
          yield* tap(root, 'Day 2026-12-20')
          yield* tap(root, 'Done')
          expect(task(root)).toEqual({ ...series, date: '2026-12-20', endDate: '2026-12-20' })
          yield* tap(root, 'Swipe Move Water lilies')
          yield* tap(root, 'List personal')
          expect(task(root)).toMatchObject({ list: 'personal', time: '10:00', repeat: 'daily' })
          expect(task(root, step.id)).toEqual({ ...step, list: 'personal', section: '' })
        }),
      notebook((d) => (d.tasks = [series, step, apples])),
    )
  })

  it('keeps Trash rows on their Restore gestures, without swipe actions', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          const row = root.get(Locator.testId('Open Water lilies')).parent!
          expect(row.props?.swipeActions).toBeUndefined()
          expect(root.all(Locator.testId('Swipe Done Water lilies'))).toHaveLength(0)
          yield* swipe(root, 'Water lilies', 'swipeLeft')
          expect(root.model()!.panel).toBe('restore')
          expect(task(root).deleted).toBe(now)
        }),
      notebook((d) => (d.tasks = [{ ...lilies, deleted: now }])),
      { list: 'trash' },
    ))

  it('leaves swipe actions off while selecting and in Kanban', () =>
    Effect.runPromise(
      Effect.gen(function* () {
        const selecting = yield* mount(notebook(), { panel: 'select' })
        const kanban = yield* mount(
          notebook((d) => (d.prefs = withListView(d.prefs, 'work', { view: 'kanban' }))),
        )
        for (const root of [selecting, kanban]) {
          const row = root.get(Locator.testId('Open Water lilies')).parent!
          expect(row.props?.swipeActions).toBeUndefined()
          expect(root.all(Locator.testId('Swipe Pin Water lilies'))).toHaveLength(0)
        }
        const row = selecting.get(Locator.testId('Open Water lilies')).parent!
        expect(row.handlers.swipeRight).toBeUndefined()
        expect(row.handlers.swipeLeft).toBeUndefined()
        const card = kanban.get(Locator.testId('Open Water lilies')).parent!
        expect(card.handlers.swipeRight).toBeUndefined()
        expect(card.handlers.swipeLeft).toBeUndefined()
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    ))
})

it('opens and reverses the drawer through the shared surface without changing tasks', () =>
  test((root) =>
    Effect.gen(function* () {
      const data = root.model()!.data
      const surface = root.container.children[0]
      if (surface._tag !== 'Element') throw new Error('Expected the app surface')
      Locator.fire(surface, 'swipeRight')
      yield* TestHost.settle
      expect(root.model()!.drawer).toBe(true)
      expect(root.get(Locator.testId('List Inbox'))).toBeDefined()
      Locator.fire(surface, 'swipeLeft')
      yield* TestHost.settle
      expect(root.model()!.drawer).toBe(false)
      expect(root.all(Locator.testId('List Inbox'))).toHaveLength(0)
      expect(root.model()!.data).toBe(data)
      yield* tap(root, 'Add task')
      expect(surface.handlers.swipeRight).toBeUndefined()
    }),
  ))
