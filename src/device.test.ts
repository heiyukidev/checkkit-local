import { Effect } from 'effect'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Notifier, notificationLayer } from './device'
import { fresh } from './initial'
import { blankTask, type Data } from './model'

type Request = {
  identifier: string
  content: { title: string; sound: unknown }
  trigger: { date?: Date; channelId?: string } | null
}
// Expo's saved request store and the alarms the operating system actually holds, kept apart
// because Android can drop an alarm while Expo still lists its request.
const expo = vi.hoisted(() => ({
  os: { OS: 'android' },
  saved: new Map<string, Request>(),
  alarms: new Map<string, { when: number; exact: boolean }>(),
  exact: false,
  granted: true,
  canAskAgain: true,
  asked: 0,
  immediate: [] as Request[],
  scheduled: [] as string[],
  cancelled: [] as string[],
}))
vi.mock('react-native', () => ({ Platform: expo.os }))
vi.mock('expo', () => ({ isRunningInExpoGo: () => false }))
vi.mock('expo-sharing', () => ({ shareAsync: async () => {} }))
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  File: class {
    exists = false
    delete() {}
  },
}))
vi.mock('expo-notifications', () => ({
  AndroidImportance: { LOW: 2, HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => null,
  setNotificationCategoryAsync: async () => null,
  dismissAllNotificationsAsync: async () => {},
  getPermissionsAsync: async () => ({ granted: expo.granted, canAskAgain: expo.canAskAgain }),
  getExactAlarmPermissionsAsync: async () => ({ granted: expo.exact }),
  requestPermissionsAsync: async () => {
    expo.asked++
    return { granted: expo.granted, canAskAgain: false }
  },
  getAllScheduledNotificationsAsync: async () => [...expo.saved.values()],
  scheduleNotificationAsync: async (request: Request) => {
    expo.scheduled.push(request.identifier)
    if (!request.trigger?.date) {
      expo.immediate.push(request)
      return request.identifier
    }
    const when = request.trigger.date.getTime()
    // Expo drops a date trigger in the past instead of firing it.
    if (when < Date.now()) return request.identifier
    expo.saved.set(request.identifier, request)
    // Android replaces an alarm whose pending intent carries the same identifier.
    expo.alarms.set(request.identifier, { when, exact: expo.exact })
    return request.identifier
  },
  cancelScheduledNotificationAsync: async (id: string) => {
    expo.cancelled.push(id)
    expo.saved.delete(id)
    expo.alarms.delete(id)
  },
  cancelAllScheduledNotificationsAsync: async () => {
    for (const id of expo.saved.keys()) expo.cancelled.push(id)
    expo.saved.clear()
    expo.alarms.clear()
  },
}))

const now = new Date(2026, 11, 13, 19).getTime()
const errors: string[] = []
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
  vi.stubGlobal('__DEV__', false)
  expo.os.OS = 'android'
  expo.saved.clear()
  expo.alarms.clear()
  Object.assign(expo, { exact: false, granted: true, canAskAgain: true, asked: 0 })
  errors.length = 0
  clearCounts()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
function clearCounts() {
  expo.immediate.length = 0
  expo.scheduled.length = 0
  expo.cancelled.length = 0
}
function notebook(...times: [string, string][]): Data {
  const data = fresh(now)
  data.tasks = times.map(([title, time]) => ({
    ...blankTask(now, 'inbox', '2026-12-13'),
    id: title,
    title,
    time,
    reminder: 0,
  }))
  return data
}
const at = (time: string) => new Date('2026-12-13T' + time).getTime()
const queue = () =>
  Effect.runPromise(
    Effect.gen(function* () {
      const notifier = yield* Notifier
      return notifier.notificationQueue((error) => errors.push(error))
    }).pipe(Effect.provide(notificationLayer)),
  )
const alarmsHeld = () =>
  Object.fromEntries([...expo.alarms].map(([id, a]) => [id.split('-')[1], a.exact]))

it('restores future alarms Android dropped while Expo kept their requests, once each', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'], ['pay', '20:00'])
  expo.exact = true
  await sync(data)
  expect(alarmsHeld()).toEqual({ call: true, pay: true })
  // Revoking exact access cancels the exact alarms but leaves Expo's saved requests.
  expo.exact = false
  expo.alarms.clear()
  clearCounts()
  await sync(data)
  expect(expo.alarms.size).toBe(0)
  await sync(data, { reconcile: true })
  expect(alarmsHeld()).toEqual({ call: false, pay: false })
  expect(expo.scheduled.toSorted()).toEqual([...expo.saved.keys()].toSorted())
  expect(expo.cancelled).toEqual([])
  expect(errors).toEqual([])
})

it('upgrades inexact fallback alarms after exact access is granted', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'])
  await sync(data)
  expect(alarmsHeld()).toEqual({ call: false })
  expo.exact = true
  await sync(data)
  expect(alarmsHeld()).toEqual({ call: false })
  await sync(data, { reconcile: true })
  expect(alarmsHeld()).toEqual({ call: true })
  expect(expo.alarms.size).toBe(1)
})

it('keeps ordinary saves and iOS incremental', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'], ['pay', '20:00'])
  await sync(data)
  clearCounts()
  await sync(data)
  expect(expo.scheduled).toEqual([])
  const edited = notebook(['call', '19:27'], ['pay', '20:30'])
  await sync(edited)
  expect(expo.scheduled).toEqual([expect.stringContaining('task-pay-')])
  expect(expo.cancelled).toEqual([expect.stringContaining('task-pay-')])

  expo.os.OS = 'ios'
  clearCounts()
  await sync(edited, { reconcile: true })
  expect(expo.scheduled).toEqual([])
  expect(expo.cancelled).toEqual([])
})

it('keeps a due alarm Android has not delivered yet, without rescheduling it', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'], ['pay', '20:00'])
  await sync(data)
  vi.setSystemTime(at('19:27:30'))
  clearCounts()
  await sync(data, { reconcile: true })
  expect(Object.keys(alarmsHeld()).toSorted()).toEqual(['call', 'pay'])
  expect(expo.scheduled).toEqual([expect.stringContaining('task-pay-')])
  expect(expo.cancelled).toEqual([])

  // A completed task, a hidden title or a late reminder older than the delivery window goes.
  data.tasks = data.tasks.map((t) => (t.id === 'call' ? { ...t, completed: Date.now() } : t))
  await sync(data)
  expect(Object.keys(alarmsHeld())).toEqual(['pay'])
  const late = notebook(['late', '19:29'])
  await sync(late)
  vi.setSystemTime(at('20:30'))
  await sync(late, { reconcile: true })
  expect(expo.alarms.size).toBe(0)
})

it('never resurrects an elapsed reminder Android already dropped', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'])
  await sync(data)
  vi.setSystemTime(at('19:27:30'))
  expo.alarms.clear()
  clearCounts()
  await sync(data, { reconcile: true })
  expect(expo.scheduled).toEqual([])
  expect(expo.alarms.size).toBe(0)
})

it('replaces silenced and hidden-title alarms instead of keeping the old sound or title', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'])
  await sync(data)
  data.prefs.sound = false
  data.prefs.titles = false
  await sync(data, { reconcile: true })
  expect([...expo.saved.values()]).toEqual([
    expect.objectContaining({
      identifier: expect.stringMatching(/-silent$/),
      content: expect.objectContaining({ title: 'Checkkit reminder', sound: false }),
    }),
  ])
  expect(expo.alarms.size).toBe(1)
})

it('schedules nothing without permission and reports it only when asked', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'])
  expo.granted = false
  await sync(data, { reconcile: true })
  expect(expo.scheduled).toEqual([])
  expect(errors).toEqual([])
  await sync(data, { request: true, reconcile: true })
  expect(expo.asked).toBe(1)
  expect(expo.scheduled).toEqual([])
  expect(errors).toEqual(['Enable notifications in system settings to receive reminders.'])
})

it('cancels every reminder on erase and leaves none to reconcile', async () => {
  const sync = await queue()
  const data = notebook(['call', '19:27'])
  await sync(data)
  await sync(data, { erase: true })
  expect(expo.saved.size).toBe(0)
  expect(expo.alarms.size).toBe(0)
  await sync(fresh(now), { reconcile: true })
  expect(expo.alarms.size).toBe(0)
})

it('checks access without prompting and uses the selected channel for a generic immediate test', async () => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const notifier = yield* Notifier
      expect(yield* notifier.reminderAccess).toMatchObject({ notifications: true, exact: false })
      yield* notifier.testReminder(false)
      expo.os.OS = 'ios'
      expect((yield* notifier.reminderAccess).exact).toBeUndefined()
      yield* notifier.testReminder(true)
      expect(expo.immediate).toEqual([
        {
          identifier: 'checkkit-test',
          content: { title: 'Checkkit test reminder', sound: false },
          trigger: { channelId: 'silent' },
        },
        {
          identifier: 'checkkit-test',
          content: { title: 'Checkkit test reminder', sound: 'default' },
          trigger: null,
        },
      ])
      expect(expo.asked).toBe(0)
      expect(expo.alarms.size).toBe(0)
    }).pipe(Effect.provide(notificationLayer)),
  )
})
