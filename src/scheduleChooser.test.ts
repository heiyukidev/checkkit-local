import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { skipRecurrence } from './editor'
import { fresh, initial } from './initial'
import { blankTask, day, type Data, type Model, type Task } from './model'

// A Wednesday, so Today, Tomorrow and Next Monday are three different days.
const now = new Date(2026, 11, 16, 8).getTime()
const lilies: Task = {
  ...blankTask(now, 'work', day(now)),
  title: 'Water lilies',
  notes: 'Use the green can',
  priority: 2,
  tags: ['garden'],
}
const rent: Task = {
  ...blankTask(now + 1, 'work', '2026-10-31'),
  title: 'Pay rent',
  time: '09:00',
  endTime: '09:30',
  endDate: '2026-10-31',
  reminder: 0,
  repeat: 'monthly',
  checks: [{ id: 'c1', title: 'Check balance', done: true }],
  snooze: { original: 1, until: 2 },
}
function notebook(tasks: Task[] = [lilies, rent]) {
  const d = fresh(now)
  d.onboarded = true
  d.tasks = tasks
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
const swipeLeft = (root: Root, title: string) => {
  Locator.fire(root.get(Locator.testId('Open ' + title)).parent!, 'swipeLeft')
  return TestHost.settle
}
const task = (root: Root, id = lilies.id) => root.model()!.data.tasks.find((t) => t.id === id)!
const test = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  data = notebook(),
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(data))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
type El = TestHost.TestElement
const texts = (node: TestHost.TestNode): { text: string; size: unknown }[] =>
  node._tag !== 'Element'
    ? []
    : node.children.flatMap((child) => {
        if (child._tag !== 'Element') return []
        if (child.tag === 'text') {
          const [inner] = child.children
          const text = inner?._tag === 'Text' ? inner.text : ''
          return [{ text, size: (child.props.style as { fontSize?: number }).fontSize }]
        }
        return texts(child)
      })
const CHOICES = ['Today', 'Tomorrow', 'Next Monday', 'Pick Date', 'Skip the Recurrence', 'Clear']
const closedOnList = { editor: null, panel: '', quick: false }

describe('quick schedule chooser', () => {
  for (const open of ['full left pull', 'Date'] as const)
    it(`opens from a ${open === 'Date' ? 'Date tap' : open} as a 310-point panel of six choices on a dim backdrop`, () =>
      test((root) =>
        Effect.gen(function* () {
          yield* open === 'Date'
            ? tap(root, 'Swipe Date Water lilies')
            : swipeLeft(root, 'Water lilies')
          expect(root.model()).toMatchObject({ panel: 'editor/schedule', quick: false })
          const chooser = root.get(Locator.testId('Schedule chooser')) as El
          expect(chooser.props.style).toMatchObject({ width: 310, borderRadius: 16 })
          const [first, second] = chooser.children.filter((c) => c._tag === 'Element')
          const ids = (r: El) => r.children.map((c) => (c as El).props.testID)
          expect(ids(first)).toEqual(['Schedule Today', 'Schedule Tomorrow', 'Schedule Next Monday'])
          expect(ids(second)).toEqual([
            'Schedule Pick Date',
            'Schedule Skip the Recurrence',
            'Schedule Clear',
          ])
          const labels = texts(chooser).filter((t) => CHOICES.includes(t.text))
          expect(labels.map((t) => t.text)).toEqual(CHOICES)
          expect(labels.every((t) => t.size === 13)).toBe(true)
          const backdrop = chooser.parent!
          expect(backdrop.props?.style).toMatchObject({ backgroundColor: '#010101c7' })
          expect(backdrop.parent!.tag).toBe('modal')
        }),
      ))

  it('saves Today, Tomorrow, Next Monday and Clear straight back to the list', () =>
    test((root) =>
      Effect.gen(function* () {
        const pick = function* (choice: string) {
          yield* swipeLeft(root, 'Water lilies')
          yield* tap(root, 'Schedule ' + choice)
          expect(root.model()).toMatchObject(closedOnList)
          return task(root)
        }
        expect(yield* pick('Tomorrow')).toEqual({ ...lilies, date: '2026-12-17' })
        expect(yield* pick('Next Monday')).toEqual({ ...lilies, date: '2026-12-21' })
        expect(yield* pick('Today')).toEqual({ ...lilies, date: '2026-12-16' })
        expect(yield* pick('Clear')).toEqual({
          ...lilies,
          date: null,
          time: null,
          reminder: null,
          repeat: 'none',
        })
      }),
    ))

  it('keeps time, length, reminder and repeat when a choice moves a repeating task', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          yield* swipeLeft(root, 'Pay rent')
          yield* tap(root, 'Schedule Tomorrow')
          expect(task(root, rent.id)).toEqual({
            ...rent,
            date: '2026-12-17',
            endDate: '2026-12-17',
          })
        }),
      notebook([rent]),
    ))

  it('saves nothing when dismissed by the backdrop or the system back gesture', () =>
    test((root) =>
      Effect.gen(function* () {
        const data = root.model()!.data
        yield* swipeLeft(root, 'Water lilies')
        yield* tap(root, 'Dismiss schedule')
        expect(root.model()).toMatchObject(closedOnList)
        expect(root.model()!.data).toBe(data)

        yield* tap(root, 'Swipe Date Water lilies')
        Locator.fire(root.get(Locator.testId('Schedule chooser')).parent!.parent!, 'close')
        yield* TestHost.settle
        expect(root.model()).toMatchObject(closedOnList)
        expect(root.model()!.data).toBe(data)
        expect(root.model()!.fields).toEqual({})
      }),
    ))

  it('leads Pick Date on to the date sheet, whose Done saves and Cancel restores back to the list', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* swipeLeft(root, 'Water lilies')
        yield* tap(root, 'Schedule Pick Date')
        expect(root.model()).toMatchObject({ panel: 'editor/date', quick: false })
        expect(root.all(Locator.testId('Schedule chooser'))).toHaveLength(0)
        yield* tap(root, 'Day 2026-12-20')
        yield* tap(root, 'Done')
        expect(root.model()).toMatchObject(closedOnList)
        expect(task(root)).toEqual({ ...lilies, date: '2026-12-20' })

        yield* tap(root, 'Swipe Date Water lilies')
        yield* tap(root, 'Schedule Pick Date')
        yield* tap(root, 'Day 2026-12-24')
        expect(task(root).date).toBe('2026-12-24')
        yield* tap(root, 'Cancel')
        expect(root.model()).toMatchObject(closedOnList)
        expect(task(root)).toEqual({ ...lilies, date: '2026-12-20' })
      }),
    ))

  it('skips a repeating task to its next date in place, keeping the day the series counts from', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          yield* swipeLeft(root, 'Pay rent')
          const skip = root.get(Locator.testId('Schedule Skip the Recurrence'))
          expect(skip.props).toMatchObject({ disabled: false })
          yield* tap(root, 'Schedule Skip the Recurrence')
          expect(root.model()).toMatchObject(closedOnList)
          const november = { ...rent, date: '2026-11-30', endDate: '2026-11-30', anchor: '2026-10-31' }
          expect(task(root, rent.id)).toEqual({ ...november, snooze: undefined })
          expect(root.model()!.data.tasks).toHaveLength(1)

          yield* swipeLeft(root, 'Pay rent')
          yield* tap(root, 'Schedule Skip the Recurrence')
          expect(task(root, rent.id)).toMatchObject({ date: '2026-12-31', anchor: '2026-10-31' })
          expect(task(root, rent.id).checks).toEqual(rent.checks)
        }),
      notebook([rent]),
    ))

  it('mutes Skip the Recurrence and saves nothing for a task that does not repeat', () =>
    test((root) =>
      Effect.gen(function* () {
        const data = root.model()!.data
        yield* swipeLeft(root, 'Water lilies')
        const skip = root.get(Locator.testId('Schedule Skip the Recurrence'))
        expect(skip.props).toMatchObject({
          disabled: true,
          accessibilityState: { disabled: true },
        })
        const label = texts(skip).find((t) => t.text === 'Skip the Recurrence')!
        expect(label).toBeDefined()
        yield* tap(root, 'Schedule Skip the Recurrence')
        expect(root.model()!.panel).toBe('editor/schedule')
        expect(root.model()!.data).toBe(data)
      }),
    ))

  it('only skips an open, dated repeating task without a live next task', () => {
    expect(skipRecurrence([lilies], lilies)).toBeNull()
    expect(skipRecurrence([], { ...rent, date: null })).toBeNull()
    expect(skipRecurrence([], { ...rent, completed: now })).toBeNull()
    const next = { ...rent, id: 'next', successorOf: rent.id, date: '2026-11-30' }
    expect(skipRecurrence([rent, next], rent)).toBeNull()
    expect(skipRecurrence([rent, { ...next, deleted: now }], rent)).toMatchObject({
      date: '2026-11-30',
    })
    const weekly = { ...rent, repeat: 'weekly' as const, interval: 2, anchor: '2026-10-17' }
    expect(skipRecurrence([], weekly)).toMatchObject({
      date: '2026-11-14',
      interval: 2,
      anchor: '2026-10-17',
    })
  })

  it('leaves Move and the ordinary editor as they were', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* tap(root, 'Swipe Move Water lilies')
        expect(root.model()).toMatchObject({ panel: 'editor/list', quick: false })
        yield* tap(root, 'List personal')
        expect(root.model()).toMatchObject(closedOnList)
        expect(task(root).list).toBe('personal')

        yield* tap(root, 'Open Pay rent')
        expect(root.model()).toMatchObject({ panel: '', quick: false })
        expect(root.model()!.editor!.id).toBe(rent.id)
        expect(root.all(Locator.testId('Schedule chooser'))).toHaveLength(0)
      }),
    ))
})
