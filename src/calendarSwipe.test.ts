import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch as apply, Checkkit } from './app'
import { entriesOn } from './calendarDates'
import { fresh, initial } from './initial'
import { blankTask, type Model, type Msg, type Patch, type Task } from './model'
import { ui, type Node } from './ui'
import { taskRow } from './calendarParts'

const now = new Date(2026, 11, 13, 12, 0).getTime()
const task = (over: Partial<Task>): Task => ({ ...blankTask(now), ...over })
const milk = task({ id: 'milk', title: 'Buy milk', date: '2026-12-14', time: '09:00' })
const daily = task({ id: 'daily', title: 'Stretch', date: '2026-12-13', repeat: 'daily' })
function model(tasks: Task[] = [milk, daily]): Model {
  const data = fresh(now)
  return { ...initial({ ...data, onboarded: true, tasks }, now), tab: 'calendar' }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const calendarMove = (t: Task): Patch => ({ panel: 'calendar/move', fields: { id: t.id } })
const row = (m: Model, t: Task, future = false) =>
  taskRow(ui(makeHelper({}, undefined), m), t, { future, move: calendarMove(t) }) as View.Element<Msg>
const elements = (root: Node) =>
  [...View.nodes(root)].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const kids = (n: View.Element<Msg>) =>
  n.children.filter((k): k is View.Element<Msg> => k._tag === 'Element')
const tray = (r: View.Element<Msg>, slot: string) => kids(r).find((k) => k.props.slot === slot)!
const patchOf = (n: View.Element<Msg>, event: string): Patch => {
  const h = n.handlers[event] as Msg | ((v: unknown) => Msg)
  return (typeof h === 'function' ? h(undefined) : h).patch
}
const button = (r: View.Element<Msg>, id: string) => elements(r).find((n) => n.props.testID === id)!
const find = (m: Model, id: string) => m.data.tasks.find((t) => t.id === id)!

describe('calendar list task swipe actions', () => {
  it('reveals compact Done and Pin on the right, and Move, Delete and Date on the left', () => {
    const r = row(model(), milk)
    expect(r.props).toMatchObject({ swipeActions: true, swipeWidths: { left: 156, right: 108 } })
    const right = tray(r, 'swipe-right')
    const left = tray(r, 'swipe-left')
    expect(right.props.primary).toBe(0)
    expect(left.props.primary).toBe(2)
    expect(kids(right).map((b) => b.props.testID)).toEqual([
      'Swipe Done Buy milk',
      'Swipe Pin Buy milk',
    ])
    expect(kids(left).map((b) => b.props.testID)).toEqual([
      'Swipe Move Buy milk',
      'Swipe Delete Buy milk',
      'Swipe Date Buy milk',
    ])
    expect(kids(left).map((b) => b.props.style)).toMatchObject(
      ['#4772fa', '#e03131', '#ff9316'].map((backgroundColor) => ({ backgroundColor, height: 36 })),
    )
    expect(
      kids(right).map((b) => (b.props.style as { backgroundColor: string }).backgroundColor),
    ).toEqual(['#0cce9c', '#ffb000'])
    // Compact: icons only, no words beside them.
    for (const b of [...kids(left), ...kids(right)]) expect(View.textOf(b)).toBe('')
    // The row's own content keeps its tap targets ahead of the trays.
    expect(
      kids(r)
        .slice(0, 2)
        .map((k) => k.props.testID),
    ).toEqual(['Complete Buy milk', 'Open Buy milk'])
  })

  it('ticks, pins, moves, schedules and trashes with an undo through the shared actions', () => {
    const m = model()
    const r = row(m, milk)
    expect(
      find(apply(m, patchOf(button(r, 'Swipe Done Buy milk'), 'press')), 'milk').completed,
    ).toBeTruthy()
    expect(find(apply(m, patchOf(r, 'swipeRight')), 'milk').completed).toBeTruthy()
    expect(find(apply(m, patchOf(button(r, 'Swipe Pin Buy milk'), 'press')), 'milk').pinned).toBe(true)
    expect(apply(m, patchOf(button(r, 'Swipe Move Buy milk'), 'press'))).toMatchObject({
      editor: { id: 'milk' },
      panel: 'editor/list',
    })
    const date = patchOf(button(r, 'Swipe Date Buy milk'), 'press')
    expect(date).toMatchObject({ editor: { id: 'milk' }, panel: 'editor/schedule' })
    expect(patchOf(r, 'swipeLeft')).toEqual(date)
    const trashed = apply(m, patchOf(button(r, 'Swipe Delete Buy milk'), 'press'))
    expect(find(trashed, 'milk').deleted).toBeTruthy()
    expect(trashed.undo?.tasks).toBe(m.data.tasks)
  })

  it('offers Reopen and Unpin on a done, pinned task', () => {
    const done = { ...milk, completed: now, pinned: true }
    const m = model([done])
    const r = row(m, done)
    expect(kids(tray(r, 'swipe-right')).map((b) => b.props.testID)).toEqual([
      'Swipe Reopen Buy milk',
      'Swipe Unpin Buy milk',
    ])
    expect(find(apply(m, patchOf(button(r, 'Swipe Unpin Buy milk'), 'press')), 'milk').pinned).toBe(
      false,
    )
  })

  it('never ticks a repeat that has not come yet', () => {
    const m = model()
    const r = row(m, daily, true)
    expect(r.handlers.swipeRight).toBeUndefined()
    expect(tray(r, 'swipe-right')).toBeUndefined()
    expect(tray(r, 'swipe-left')).toBeUndefined()
    expect(r.props.swipeActions).toBeUndefined()
    expect(r.handlers.swipeLeft).toBeUndefined()
    expect(elements(r).some((n) => n.props.testID === 'Complete Stretch')).toBe(false)
    expect(find(m, 'daily').completed).toBeFalsy()
  })

  it('keeps the long press on the calendar move sheet', () => {
    const r = row(model(), milk)
    expect(patchOf(button(r, 'Open Buy milk'), 'longPress')).toMatchObject({ panel: 'calendar/move' })
  })
})

describe('calendar list task swipe actions on the calendar tab', () => {
  const mount = () => {
    const data = fresh(now)
    const prefs = { ...data.prefs, calendarView: 'list', calendarHint: true }
    const m = initial({ ...data, onboarded: true, tasks: [milk, daily], prefs }, now)
    return TestHost.mount(Checkkit, { initial: { ...m, tab: 'calendar', date: '2026-12-14' } })
  }
  type Root = Effect.Success<ReturnType<typeof mount>>
  const run = <E>(
    body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        yield* body(yield* mount())
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    )
  const press = (root: Root, id: string) => {
    Locator.fire(root.get(Locator.testId(id)), 'press')
    return TestHost.settle
  }

  it('opens the shared pickers from the trays and stays on the calendar', () =>
    run((root) =>
      Effect.gen(function* () {
        const r = root.get(Locator.testId('Open Buy milk')).parent!
        expect(r.props?.swipeActions).toBe(true)
        yield* press(root, 'Swipe Date Buy milk')
        expect(root.model()).toMatchObject({ tab: 'calendar', panel: 'editor/schedule' })
        expect(root.all(Locator.testId('Schedule chooser'))).toHaveLength(1)
        Locator.fire(root.get(Locator.testId('Schedule chooser')).parent!.parent!, 'close')
        yield* TestHost.settle
        expect(root.model()).toMatchObject({ tab: 'calendar', editor: null, panel: '' })
        yield* press(root, 'Swipe Move Buy milk')
        expect(root.model()).toMatchObject({ tab: 'calendar', panel: 'editor/list' })
        yield* press(root, 'List personal')
        expect(root.model()).toMatchObject({ tab: 'calendar', editor: null, panel: '' })
        expect(root.model()!.data.tasks.find((t) => t.id === 'milk')!.list).toBe('personal')
      }),
    ))

  it('lists a later repeat as the stored task, so its pickers edit the series in place', () => {
    const [entry] = entriesOn([daily], '2026-12-20', {
      filter: '',
      completed: false,
      succeeded: new Set(),
    })
    expect(entry).toMatchObject({ kind: 'repeat' })
    expect(entry.task).toBe(daily)
  })
})
