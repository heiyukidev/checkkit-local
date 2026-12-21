import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, change, day } from './model'
import { arrange } from './organize'
import { alarms, reminderAction } from './reminders'
import { visible } from './tasks'

const now = new Date(2026, 11, 13, 8).getTime()
const work = {
  ...blankTask(now, 'work', day(now)),
  title: 'Water lilies',
  time: '10:00',
  reminder: 0,
  tags: ['garden'],
}
const child = { ...blankTask(now + 1, 'work'), title: 'Fill can', parent: work.id }
const home = { ...blankTask(now + 2, 'personal', day(now)), title: 'Pick apples' }
const deleted = { ...blankTask(now + 3, 'work'), deleted: now }
function notebook() {
  const d = fresh(now)
  d.onboarded = true
  d.tasks = [work, child, home, deleted]
  d.prefs.calendarFilter = 'list:work'
  d.filters = [
    { id: 'outside', name: 'Outside', query: '', tag: 'garden', list: '', priority: '', when: '' },
  ]
  return d
}

it('archives a list without losing its tasks and restores its active views and future alarms', () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const data = notebook()
      const root = yield* TestHost.mount(Checkkit, { initial: initial(data, now) })
      const press = (label: string) => {
        Locator.fire(root.get(Locator.testId(label)), 'press')
        return TestHost.settle
      }
      const when = alarms(data, now)[0].when
      for (const label of ['Lists', 'Customize lists', 'Work', 'Archive list']) yield* press(label)
      const archived = root.model()!
      expect(visible(archived, 'today')).toEqual([home])
      expect(visible(archived, 'all')).toEqual([home])
      expect(visible(archived, '#garden')).toEqual([])
      expect(visible(archived, 'outside')).toEqual([])
      expect(visible(archived, 'trash')).toEqual([deleted])
      expect(archived.data.tasks).toEqual(data.tasks)
      expect(alarms(archived.data, now)).toEqual([])
      expect(reminderAction(archived.data, work.id, when, 'complete', now)).toBeNull()
      yield* press('Lists')
      yield* press('Search')
      expect(root.text()).toContain(home.title)
      expect(root.text()).not.toContain(work.title)
      root.send(change({ tab: 'calendar', panel: '' }))
      yield* TestHost.settle
      expect(root.text()).toContain(home.title)
      expect(root.text()).not.toContain(work.title)
      yield* press('Add task')
      expect(root.model()?.editor?.list).toBe('inbox')
      for (const screen of [
        { tab: 'matrix', panel: '' },
        { tab: 'focus', panel: 'focus/full/link' },
      ] as const) {
        root.send(change({ ...screen, editor: null, quick: false }))
        yield* TestHost.settle
        expect(root.text()).toContain(home.title)
        expect(root.text()).not.toContain(work.title)
      }
      root.send(change({ tab: 'tasks', panel: '' }))
      yield* TestHost.settle
      for (const label of ['Lists', 'Customize lists', 'Restore Work']) yield* press(label)
      const restored = root.model()!
      expect(visible(restored, 'today')).toEqual([work, home])
      expect(visible(restored, '#garden')).toEqual([work])
      expect(restored.data.tasks).toEqual(data.tasks)
      expect(alarms(restored.data, now)).toEqual(alarms(data, now))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  ))

it('starts in Inbox when Welcome is archived', () => {
  const data = notebook()
  data.lists.find((l) => l.id === 'welcome')!.archived = true
  expect(initial(data, now).list).toBe('inbox')
})

it('moving a subtask out of a list keeps it separate when its former parent is archived or trashed', () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const data = notebook()
      const root = yield* TestHost.mount(Checkkit, { initial: { ...initial(data, now), list: 'work' } })
      for (const label of ['Open Fill can', 'List', 'List personal']) {
        Locator.fire(root.get(Locator.testId(label)), 'press')
        yield* TestHost.settle
      }
      const moved = root.model()!.data.tasks.find((t) => t.id === child.id)!
      expect(moved.list).toBe('personal')
      expect(moved.parent).toBeUndefined()
      const trashed = arrange(root.model()!.data.tasks, [work.id], 'trash', now)
      expect(trashed.find((t) => t.id === child.id)?.deleted).toBeUndefined()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  ))

it('explains where a task will go before restoring to an archived list', () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const data = notebook()
      data.lists.find((l) => l.id === 'work')!.archived = true
      data.tasks = [{ ...deleted, title: 'Water can' }]
      const root = yield* TestHost.mount(Checkkit, {
        initial: { ...initial(data, now), list: 'trash' },
      })
      Locator.fire(root.get(Locator.testId('Open Water can')), 'press')
      yield* TestHost.settle
      expect(root.text()).toContain('Work is archived')
      Locator.fire(root.get(Locator.testId('Restore')), 'press')
      yield* TestHost.settle
      expect(root.model()!.data.tasks[0].deleted).toBeUndefined()
      expect(root.model()!.data.lists.find((l) => l.id === 'work')?.archived).toBe(true)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  ))

it.each(['press', 'longPress', 'swipeLeft', 'swipeRight', 'checkbox'])(
  'opens Restore without changing a deleted repeating task on %s',
  (gesture) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const data = notebook()
        data.lists.find((l) => l.id === 'work')!.archived = true
        data.tasks = [{ ...work, deleted: now, title: 'Water can', repeat: 'daily' }]
        const root = yield* TestHost.mount(Checkkit, {
          initial: { ...initial(data, now), list: 'trash' },
        })
        const title = root.get(Locator.testId('Open Water can'))
        if (gesture === 'checkbox') Locator.fire(root.get(Locator.testId('Restore Water can')), 'press')
        else Locator.fire(gesture.startsWith('swipe') ? title.parent! : title, gesture)
        yield* TestHost.settle
        expect(root.model()!.data.tasks).toEqual(data.tasks)
        expect(root.text()).toContain('Work is archived')
        expect(root.all(Locator.testId('Restore'))).toHaveLength(1)
      }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
    ),
)

it('offers bulk task actions in Work but leaves them out of Trash', () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const data = notebook()
      const root = yield* TestHost.mount(Checkkit, {
        initial: { ...initial(data, now), list: 'trash', panel: 'menu' },
      })
      expect(root.text()).not.toContain('Select')
      const live = yield* TestHost.mount(Checkkit, {
        initial: { ...initial(data, now), list: 'work', panel: 'menu' },
      })
      expect(live.text()).toContain('Select')
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  ))
