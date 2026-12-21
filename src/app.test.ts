import { describe, it, expect } from 'vitest'
import { Effect } from 'effect'
import { TestHost, Locator } from 'effect/ui/testing'
import { applyPatch, Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, change, day } from './model'
import { alarms } from './reminders'
import { fire, now, ready, run, type Root } from './appTestHost'

describe('Checkkit on the Effect UI test host', () => {
  it('starts offline and edits a list through the same controls as the native app', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* ready(root)
        yield* fire(root, 'Lists')
        yield* fire(root, 'Add list or tag')
        yield* fire(root, 'List')
        yield* fire(root, 'Name', 'Garden')
        yield* fire(root, 'Save')
        expect(root.text()).toContain('Garden')
        expect(root.model()?.data.lists.at(-1)?.name).toBe('Garden')
        yield* fire(root, 'Add task')
        expect(root.model()?.editor?.list).toBe(root.model()?.list)
      }),
    ))
  it('completes, filters, searches and restores a dated task', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* ready(root)
        const task = {
          ...blankTask(now, 'inbox', day(now)),
          title: 'Check lilies',
          reminder: 0,
          time: '11:00',
        }
        root.send(change({ save: { tasks: [task] }, list: 'today' }))
        yield* TestHost.settle
        expect(alarms(root.model()!.data, now)).toHaveLength(1)
        yield* fire(root, 'Complete Check lilies')
        expect(root.text()).toContain('Completed')
        expect(alarms(root.model()!.data, now)).toHaveLength(0)
        yield* fire(root, 'Reopen Check lilies')
        yield* fire(root, 'Lists')
        yield* fire(root, 'Search')
        yield* fire(root, 'Search tasks', 'other')
        expect(root.text()).toContain('No tasks')
        yield* fire(root, 'Dismiss')
        Locator.fire(root.get(Locator.testId('Open Check lilies')), 'longPress')
        yield* TestHost.settle
        expect(root.text()).toContain('1 Selected')
        yield* fire(root, 'Trash selected')
        expect(root.text()).not.toContain('Check lilies')
        yield* fire(root, 'List options')
        yield* fire(root, 'More')
        yield* fire(root, 'Trash')
        yield* fire(root, 'Open Check lilies')
        yield* fire(root, 'Restore')
        expect(root.model()!.data.tasks[0].deleted).toBeUndefined()
      }),
    ))
  it('navigates every core tab, starts a focus session and observes an elapsed deadline', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* ready(root)
        for (const name of ['Calendar', 'Habit', 'Settings', 'Tasks', 'Focus'])
          yield* fire(root, name + ' tab')
        expect(root.text()).toContain('25:00')
        yield* fire(root, 'Start')
        root.send(change({ now: now + 1500001, action: 'tick' }))
        yield* TestHost.settle
        expect(root.model()?.data.timer.history[0].seconds).toBe(1500)
      }),
    ))
})
it('saves the parsed date, priority and tags, then shows the task in Today', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      yield* fire(root, 'Add task')
      yield* fire(root, 'What would you like to do?', 'Call dentist today !1 #health')
      const submit = root.get(Locator.testId('What would you like to do?'))
      Locator.fire(submit, 'submit')
      yield* TestHost.settle
      expect(root.model()?.data.tasks[0]).toMatchObject({
        title: 'Call dentist',
        priority: 3,
        tags: ['health'],
        date: '2026-12-12',
      })
      if (root.model()?.editor) yield* fire(root, 'Dismiss')
      yield* fire(root, 'Lists')
      yield* fire(root, 'List Today')
      expect(root.text()).toContain('Call dentist')
      yield* fire(root, 'Open Call dentist')
      expect(root.text()).toContain('#health')
    }),
  ))
it('rolls back a failed write without submitting it again', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      const saved = root.model()!.data
      root.send(change({ save: { tasks: [] } }))
      yield* TestHost.settle
      const writes = root.emitted.length
      root.send(change({ data: saved, error: 'Could not save' }))
      yield* TestHost.settle
      expect(root.text()).toContain('Getting Started')
      expect(root.emitted.length).toBe(writes)
    }),
  ))

it('undo restores the completed task and is invalidated by a later edit', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      const task = root.model()!.data.tasks[0]
      yield* fire(root, 'Complete ' + task.title)
      expect(root.model()?.data.tasks[0].completed).toBe(now)
      yield* fire(root, 'Undo')
      expect(root.model()?.data.tasks[0].completed).toBeNull()
      yield* fire(root, 'Complete ' + task.title)
      root.send(change({ action: 'tick', now: now + 5100 }))
      yield* TestHost.settle
      expect(root.model()?.undo).toBeUndefined()
    }),
  ))
it('offers automatic updates only on OTA builds and preserves the device opt-out', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ tab: 'settings', panel: 'settings/full/general' }))
      yield* TestHost.settle
      expect(root.text()).not.toContain('Automatic updates')
      const updates = { enabled: true, version: '1.0.1 · Built in' }
      root.send(change({ updates }))
      yield* TestHost.settle
      expect(root.text()).toContain(updates.version)
      yield* fire(root, 'Automatic updates')
      expect(root.emitted.at(-1)?.action).toBe('toggleUpdates')
      const disabled = { ...updates, enabled: false }
      root.send(change({ updates: disabled }))
      yield* TestHost.settle
      const restored = { ...fresh(now), onboarded: true, tasks: [] }
      root.send(change({ ...initial(restored, now), recovery: false }))
      yield* TestHost.settle
      expect(root.model()?.data.tasks).toEqual([])
      expect(root.model()?.updates).toEqual(disabled)
      root.send(change({ action: 'erase' }))
      yield* TestHost.settle
      expect(root.model()?.updates).toEqual(disabled)
      expect(root.model()?.data).not.toHaveProperty('updates')
    }),
  ))

it('offers a raw export and requires confirmation for a recovery reset or restore', () =>
  run((root) =>
    Effect.gen(function* () {
      root.send(change({ recovery: true }))
      yield* TestHost.settle
      yield* fire(root, 'Export original data')
      expect(root.emitted.at(-1)?.action).toBe('raw')
      yield* fire(root, 'Reset Checkkit')
      yield* fire(root, 'Cancel')
      yield* fire(root, 'Restore backup')
      yield* fire(root, 'Cancel restore')
      expect(root.emitted).toHaveLength(1)
      yield* fire(root, 'Restore backup')
      yield* fire(root, 'Choose backup')
      expect(root.emitted.at(-1)?.action).toBe('import')
      expect(root.model()?.panel).toBe('settings/import')
      expect(root.text()).toContain('Restoring backup')
      yield* fire(root, 'Dismiss')
      expect(root.model()?.panel).toBe('settings/import')
      expect(root.emitted).toHaveLength(2)
    }),
  ))

it('reorders only visible peers on a held drag and lets the user undo the move', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      const tasks = root.model()!.data.tasks
      const [a, b, c, other] = tasks
      const reorder = [a, other, b, c]
      root.send(change({ save: { tasks: reorder } }))
      yield* TestHost.settle
      Locator.fire(root.get(Locator.testId('Open ' + a.title)), 'drag', { dx: 0, dy: 120 })
      yield* TestHost.settle
      expect(root.model()?.data.tasks).toEqual([b, other, c, a])
      yield* fire(root, 'Undo')
      expect(root.model()?.data.tasks).toEqual(reorder)
    }),
  ))
it("marks one occurrence Won't Do, keeps the next one active and allows reopening", () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      const task = {
        ...blankTask(now, 'welcome', day(now)),
        title: 'Cycling',
        repeat: 'daily' as const,
        time: '10:00',
        reminder: 0,
      }
      root.send(change({ save: { tasks: [task] } }))
      yield* TestHost.settle
      Locator.fire(root.get(Locator.testId('Open Cycling')), 'longPress')
      yield* TestHost.settle
      yield* fire(root, 'More for selected')
      yield* fire(root, "Won't Do")
      expect(root.text()).toContain("Won't Do")
      const data = root.model()!.data
      expect(data.tasks[0]).toMatchObject({ date: '2026-12-13', completed: null })
      expect(data.tasks[0].skipped).toBeFalsy()
      expect(data.tasks[1]).toMatchObject({ skipped: true, completed: now })
      expect(alarms(data, now)).toHaveLength(1)
      yield* fire(root, 'Reopen Cycling')
      expect(root.model()!.data.tasks[1].skipped).toBeFalsy()
      expect(root.text()).not.toContain("Won't Do")
    }),
  ))
it('selects a focus sound through the same menu used by the phone', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      yield* fire(root, 'Focus tab')
      yield* fire(root, 'Focus menu')
      yield* fire(root, 'Focus sounds')
      yield* fire(root, 'White noise')
      expect(root.model()?.data.prefs.focusSound).toBe('White noise')
      expect(root.model()?.panel).toBe('')
    }),
  ))

const due = { ...blankTask(now, 'inbox', day(now)), title: 'Read', reminder: 0, time: '08:00' }
const response = (action: string) =>
  change({ reminder: { id: due.id, when: now, action, received: now + 5 } })
it('snoozes immediately with quick add open and waits to open a tapped task until the draft closes', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ save: { tasks: [due] } }))
      yield* TestHost.settle
      yield* fire(root, 'Add task')
      yield* fire(root, 'What would you like to do?', 'Unfinished')
      root.send(response('snooze'))
      yield* TestHost.settle
      expect(root.model()?.editor?.title).toBe('Unfinished')
      expect(alarms(root.emitted.at(-1)!.data, now)[0]?.when).toBe(now + 600005)
      root.send(
        change({
          reminder: { id: due.id, when: now + 600005, action: 'open', received: now + 600006 },
        }),
      )
      yield* TestHost.settle
      expect(root.model()?.editor?.title).toBe('Unfinished')
      yield* fire(root, 'Dismiss')
      expect(root.model()?.editor?.title).toBe('Read')
      expect(root.model()?.quick).toBe(false)
    }),
  ))
it('completes the currently edited task without losing edits or reopening it on the next change', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ save: { tasks: [due] }, editor: due, quick: false }))
      yield* TestHost.settle
      root.send(response('complete'))
      yield* TestHost.settle
      expect(root.model()?.editor?.completed).toBe(now + 5)
      expect(root.emitted.at(-1)?.data.tasks[0].completed).toBe(now + 5)
      expect(root.emitted.at(-1)?.action).toBe('reminder')
      yield* fire(root, 'Title', 'Read chapter two')
      expect(root.model()?.data.tasks[0]).toMatchObject({
        title: 'Read chapter two',
        completed: now + 5,
      })
      expect(root.model()?.editor).toEqual(root.model()?.data.tasks[0])
    }),
  ))
it('replays actions after restore cancellation and forgets them when replacing a notebook', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ save: { tasks: [due] }, busy: 'Restoring' }))
      root.send(response('complete'))
      yield* TestHost.settle
      expect(root.model()?.data.tasks[0].completed).toBeNull()
      root.send(change({ busy: undefined }))
      yield* TestHost.settle
      expect(root.model()?.data.tasks[0].completed).toBe(now + 5)
      root.send(change({ busy: 'Restoring' }))
      root.send(response('complete'))
      root.send(change({ busy: undefined, data: { ...fresh(now), onboarded: true, tasks: [due] } }))
      yield* TestHost.settle
      expect(root.model()?.data.tasks[0].completed).toBeNull()
    }),
  ))
it('keeps duplicates, lists and filters distinct when the clock and collection size repeat', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      const { lists } = root.model()!.data
      const filter = {
        name: 'Existing',
        id: 'filter-' + now + '-1',
        query: '',
        list: '',
        tag: '',
        when: '',
        priority: '',
      }
      const tasks = [due, { ...due, id: 'copy-' + now + '-2', title: 'Existing copy' }]
      root.send(
        change({
          save: {
            tasks,
            filters: [filter],
            lists: [
              ...lists,
              { ...lists[0], name: 'Existing list', id: 'list' + now + '-' + (lists.length + 1) },
            ],
          },
          panel: 'options',
          fields: { id: due.id },
        }),
      )
      yield* TestHost.settle
      yield* fire(root, 'Duplicate')
      expect(new Set(root.model()!.data.tasks.map((t) => t.id)).size).toBe(3)
      root.send(change({ panel: 'newList', fields: { name: 'Second list' } }))
      yield* TestHost.settle
      yield* fire(root, 'Save')
      expect(new Set(root.model()!.data.lists.map((l) => l.id)).size).toBe(lists.length + 2)
      root.send(change({ panel: 'filter', fields: { name: 'Second' } }))
      yield* TestHost.settle
      yield* fire(root, 'Save filter')
      expect(root.model()?.data.filters?.map((f) => f.name)).toEqual(['Existing', 'Second'])
    }),
  ))
it('waits for a half-filled list form before opening the task from a notification', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ save: { tasks: [due] }, panel: 'newList', fields: { name: 'Keep me' } }))
      root.send(response('open'))
      yield* TestHost.settle
      expect(root.model()?.fields.name).toBe('Keep me')
      expect(root.model()?.editor).toBeNull()
      yield* fire(root, 'Save')
      expect(root.model()?.data.lists.at(-1)?.name).toBe('Keep me')
      expect(root.model()?.editor?.title).toBe('Read')
    }),
  ))

it('opens a reminder immediately over a task action menu', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ save: { tasks: [due] }, list: 'today' }))
      yield* TestHost.settle
      Locator.fire(root.get(Locator.testId('Open Read')), 'longPress')
      yield* TestHost.settle
      yield* fire(root, 'More for selected')
      expect(root.model()?.panel).toBe('options')
      root.send(response('open'))
      yield* TestHost.settle
      expect(root.model()?.editor?.id).toBe(due.id)
      expect(root.model()?.panel).toBe('')
      expect(root.model()?.pendingReminders).toBeUndefined()
    }),
  ))

it('waits for edits to an existing list before opening a reminder', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      root.send(change({ save: { tasks: [due] }, panel: 'editList', fields: { id: 'work' } }))
      yield* TestHost.settle
      yield* fire(root, 'Name', 'Studio')
      root.send(response('open'))
      yield* TestHost.settle
      expect(root.model()?.editor).toBeNull()
      yield* fire(root, 'Save')
      expect(root.model()?.data.lists.find((l) => l.id === 'work')?.name).toBe('Studio')
      expect(root.model()?.editor?.id).toBe(due.id)
    }),
  ))

it('does not mistake navigation fields or an empty search for a draft', () => {
  const m = initial({ ...fresh(now), onboarded: true, tasks: [due] }, now)
  for (const [panel, fields] of [
    ['restore', { id: due.id }],
    ['calendar/move', { id: due.id, month: '2026-12' }],
    ['matrix/move', { id: due.id }],
    ['habits/full/detail/h', { back: 'habits/full/stats' }],
    ['focus/full/link', { focusSearch: '' }],
    ['editList', { id: 'work' }],
  ] as const) {
    const next = applyPatch({ ...m, panel, fields }, response('open').patch)
    expect(next.editor?.id, panel).toBe(due.id)
    expect(next.panel, panel).toBe('')
  }
  for (const [panel, fields] of [
    ['calendar/move', { id: due.id, time: '16:30' }],
    ['editList', { id: 'work', folder: '' }],
    ['filter', { name: 'My filter' }],
    ['countdown/edit', { name: 'Holiday' }],
  ] as const) {
    const next = applyPatch({ ...m, panel, fields }, response('open').patch)
    expect(next.editor, panel).toBeNull()
    expect(next.fields, panel).toEqual(fields)
    expect(applyPatch(next, { action: 'back' }).editor?.id, panel).toBe(due.id)
  }
})

it('keeps dictation off in quick add and the widget entry, and ignores stale speech events', () =>
  run((root) =>
    Effect.gen(function* () {
      root.send(change({ shortcut: 'add' }))
      yield* TestHost.settle
      for (let i = 0; i < 3; i++) yield* fire(root, 'Continue')
      expect(root.model()?.quick).toBe(true)
      const noDictation = () => {
        for (const id of ['Dictate task', 'Cancel dictation'])
          expect(root.query(Locator.testId(id)), id).toBeUndefined()
        expect(root.text()).not.toContain('Listening')
      }
      noDictation()
      root.get(Locator.testId('Add task'))
      yield* fire(root, 'What would you like to do?', 'Buy apples tomorrow at 9am')
      yield* fire(root, 'Description', 'Keep this note')
      for (const patch of [
        { speech: { status: 'listening' } },
        { speechResult: { transcript: 'Late transcript' } },
        { speechResult: { code: 'E_PERMISSION' } },
        { speechResult: { code: 'E_UNAVAILABLE' } },
      ] as const) {
        root.send(change(patch))
        yield* TestHost.settle
        expect(root.model()?.speech).toBeUndefined()
        expect(root.model()?.editor).toMatchObject({
          title: 'Buy apples tomorrow at 9am',
          notes: 'Keep this note',
        })
        noDictation()
      }
      yield* fire(root, 'Add task')
      expect(root.model()?.data.tasks[0]).toMatchObject({
        title: 'Buy apples',
        notes: 'Keep this note',
        date: '2026-12-13',
        time: '09:00',
      })
      expect(root.emitted.length).toBeGreaterThan(0)
      expect(root.emitted.every((e) => e.speech === undefined)).toBe(true)
    }),
  ))

it('opens the widget destination after setup and leaves active forms untouched', () =>
  run((root) =>
    Effect.gen(function* () {
      root.send(change({ shortcut: 'add' }))
      yield* TestHost.settle
      expect(root.model()?.editor).toBeNull()
      for (let i = 0; i < 3; i++) yield* fire(root, 'Continue')
      expect(root.model()?.editor?.list).toBe('inbox')
      yield* fire(root, 'What would you like to do?', 'Keep this')
      root.send(change({ shortcut: 'today' }))
      yield* TestHost.settle
      expect(root.model()?.editor?.title).toBe('Keep this')
      yield* fire(root, 'Dismiss')
      root.send(change({ shortcut: 'today' }))
      yield* TestHost.settle
      expect(root.model()?.list).toBe('today')
      yield* fire(root, 'Lists')
      yield* fire(root, 'Add list or tag')
      yield* fire(root, 'List')
      yield* fire(root, 'Name', 'Unsaved')
      root.send(change({ shortcut: 'add' }))
      yield* TestHost.settle
      expect(root.model()?.fields.name).toBe('Unsaved')
      expect(root.model()?.editor).toBeNull()
    }),
  ))

it('keeps onboarding choices when going back with the device button', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* fire(root, 'Countdown')
      yield* fire(root, 'Continue')
      yield* fire(root, 'Shopping')
      root.send(change({ action: 'back' }))
      yield* TestHost.settle
      expect(root.text()).toContain('Choose the features')
      yield* ready(root)
      expect(root.model()?.data.prefs.tabs).toContain('countdown')
      expect(root.model()?.data.lists.some((l) => l.id === 'shopping')).toBe(true)
    }),
  ))

it('shows Tomorrow only when populated and restores the drawer on Back', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      for (const label of [
        'Lists',
        'Customize lists',
        'Smart Lists',
        'Tomorrow',
        'Show if not empty',
        'All',
        'Show',
        'Back to lists',
      ])
        yield* fire(root, label)
      expect(root.model()?.drawer).toBe(true)
      expect(root.text()).not.toContain('Tomorrow')
      expect(root.text()).toContain('All')
      const tasks = [{ ...blankTask(now, 'inbox', '2026-12-13'), title: 'Book tickets' }]
      root.send(change({ save: { tasks } }))
      yield* TestHost.settle
      yield* fire(root, 'List Tomorrow')
      expect(root.text()).toContain('Book tickets')
      yield* fire(root, 'Lists')
      yield* fire(root, 'Customize lists')
      yield* fire(root, 'Smart Lists')
      yield* fire(root, 'Tomorrow')
      yield* fire(root, 'Cancel')
      root.send(change({ action: 'back' }))
      yield* TestHost.settle
      expect(root.model()?.drawer).toBe(true)
      expect(root.model()?.data.prefs.listVisibility).toEqual({
        all: 'Show',
        tomorrow: 'Show if not empty',
      })
    }),
  ))

it('retains the calendar color when renaming a list', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      for (const label of [
        'Lists',
        'Customize lists',
        'Work',
        'List color Green',
        'Save',
        'Lists',
        'Customize lists',
        'Work',
      ])
        yield* fire(root, label)
      yield* fire(root, 'Name', 'Office')
      yield* fire(root, 'Save')
      expect(root.model()?.data.lists.find((l) => l.id === 'work')).toMatchObject({
        name: 'Office',
        color: '#3fae7a',
      })
    }),
  ))

it('keeps Undo available for five seconds from the trash action between screen refreshes', () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const pressedAt = now + 3250
      const root = yield* TestHost.mount(Checkkit, {
        initial: initial(fresh(now), now),
        clock: () => pressedAt,
      })
      yield* ready(root)
      const task = root.model()!.data.tasks[0]
      yield* fire(root, 'Open ' + task.title)
      yield* fire(root, 'More')
      yield* fire(root, 'Move to Trash')
      expect(root.model()?.data.tasks[0].deleted).toBeTruthy()
      root.send(change({ action: 'tick', now: pressedAt + 4999 }))
      yield* TestHost.settle
      expect(root.model()?.undo?.expires).toBe(pressedAt + 5000)
      yield* fire(root, 'Undo')
      expect(root.model()?.data.tasks[0].deleted).toBeUndefined()
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  ))

describe('Sounds & Notifications on the shared event path', () => {
  const page = (
    root: Root,
    reminderAccess?: { notifications: boolean; canAskAgain?: boolean; exact?: boolean },
  ) =>
    Effect.gen(function* () {
      yield* ready(root)
      yield* fire(root, 'Settings tab')
      yield* fire(root, 'Sounds & Notifications')
      const before = root.emitted.length
      root.send(change({ reminderAccess }))
      yield* TestHost.settle
      // Reporting access is never a prompt or a save.
      expect(root.emitted).toHaveLength(before)
    })
  const emits = (root: Root, label: string, action: string) =>
    Effect.gen(function* () {
      const data = root.model()!.data
      const before = root.emitted.length
      yield* fire(root, label)
      expect(root.emitted).toHaveLength(before + 1)
      expect(root.emitted.at(-1)?.action).toBe(action)
      expect(root.emitted.at(-1)?.data).toBe(data)
      expect(root.model()!.data).toBe(data)
      expect(root.model()!.data).not.toHaveProperty('reminderAccess')
    })
  it('on Android with exact alarms missing, offers access and a test without saving', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* page(root, { notifications: true, exact: false })
        expect(root.text()).toContain('Allowed')
        expect(root.text()).toContain('Not allowed')
        expect(root.text()).toContain('several minutes late')
        expect(root.text()).not.toContain('Allow notifications')
        yield* emits(root, 'Allow exact alarms', 'exactAlarms')
        yield* emits(root, 'Test reminder', 'testReminder')
        root.send(change({ reminderAccess: { notifications: true, exact: true } }))
        yield* TestHost.settle
        expect(root.text()).not.toContain('Allow exact alarms')
        expect(root.text()).toContain('Battery restrictions')
      }),
    ))
  it('on iOS shows no exact alarm row and still tests a reminder', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* page(root, { notifications: true })
        expect(root.text()).not.toContain('Exact alarms')
        expect(root.text()).not.toContain('Allow exact alarms')
        yield* emits(root, 'Test reminder', 'testReminder')
      }),
    ))
  it('explains denied notifications, keeps Allow notifications and hides the test', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* page(root, { notifications: false, exact: true })
        expect(root.text()).toContain('Reminders will not appear')
        expect(root.text()).not.toContain('Test reminder')
        yield* emits(root, 'Allow notifications', 'notify')
      }),
    ))
  it('opens system settings when the OS can no longer prompt', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* page(root, { notifications: false, canAskAgain: false })
        expect(root.text()).not.toContain('Allow notifications')
        yield* emits(root, 'Open system settings', 'notificationSettings')
      }),
    ))
  it('keeps Allow notifications before the host reports access', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* page(root)
        expect(root.text()).not.toContain('Exact alarms')
        expect(root.text()).toContain('Allow notifications')
        expect(root.text()).not.toContain('Test reminder')
      }),
    ))
  it('hides every reminder action while local reminders are off', () =>
    run((root) =>
      Effect.gen(function* () {
        yield* page(root, { notifications: false, exact: false })
        yield* fire(root, 'Local reminders')
        expect(root.model()!.data.prefs.reminders).toBe(false)
        for (const label of [
          'Allow notifications',
          'Allow exact alarms',
          'Test reminder',
          'Exact alarms',
          'Reminders will not appear',
        ])
          expect(root.text()).not.toContain(label)
        yield* fire(root, 'Local reminders')
        expect(root.emitted.at(-1)?.action).toBe('notify')
        expect(root.text()).toContain('Allow exact alarms')
      }),
    ))
  it('keeps the reported access when the notebook is erased', () =>
    run((root) =>
      Effect.gen(function* () {
        const reminderAccess = { notifications: true, exact: false }
        yield* page(root, reminderAccess)
        root.send(change({ action: 'erase' }))
        yield* TestHost.settle
        expect(root.model()?.reminderAccess).toEqual(reminderAccess)
        expect(root.model()?.data).not.toHaveProperty('reminderAccess')
      }),
    ))
})
