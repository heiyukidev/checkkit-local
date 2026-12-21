import { it, expect } from 'vitest'
import { fresh } from './initial'
import { alarms, planNotifications, sameAlarms, reminderAction } from './reminders'
import { blankTask } from './model'
it('plans local alarms with offsets, suppressing completed, trashed and past tasks', () => {
  const now = new Date(2026, 11, 12, 8).getTime()
  const data = fresh(now)
  const t = { ...blankTask(now, 'inbox', '2026-12-12'), time: '09:00', reminder: 15, title: 'Review' }
  data.tasks = [t, { ...t, deleted: now }, { ...t, completed: now }, { ...t, time: '07:00' }]
  expect(alarms(data, now)).toMatchObject([
    { when: new Date(2026, 11, 12, 8, 45).getTime(), title: 'Review' },
  ])
  data.prefs.titles = false
  expect(alarms(data, now)[0].title).toBe('Checkkit reminder')
  data.prefs.reminders = false
  expect(alarms(data, now)).toEqual([])
})
it('reschedules after an offline restart and skips checked habits and paused timers', () => {
  const now = new Date(2026, 11, 12, 8).getTime()
  const data = fresh(now)
  data.habits = [
    {
      name: 'Practice',
      id: 'h',
      start: '2026-12-12',
      goal: 1,
      section: 'Others',
      unit: '',
      days: [6],
      logs: { '2026-12-12': 1 },
      color: 'blue',
      icon: '🎹',
      reminder: '10:15',
    },
  ]
  data.timer = { ...data.timer, started: now - 60000 }
  expect(alarms(data, now)[0].when).toBe(now + 24 * 60000)
  data.timer.started = null
  expect(alarms(data, now)[0].when).toBe(new Date(2026, 11, 19, 10, 15).getTime())
})
it('schedules an all-day reminder from local midnight', () => {
  const now = new Date(2026, 11, 12, 8).getTime()
  const data = fresh(now)
  data.tasks = [{ ...blankTask(now, 'inbox', '2026-12-13'), reminder: -540 }]
  expect(alarms(data, now)[0].when).toBe(new Date(2026, 11, 13, 9).getTime())
})

it('reserves device slots for upcoming tasks when habits fill the schedule', () => {
  const all = Array.from({ length: 80 }, (_, i) => ({ id: 'habit-' + i, when: i, title: 'Check in' }))
  const task = { id: 'task-later', when: 400, title: 'Renew' }
  const plan = planNotifications([...all, task], 64)
  expect(plan).toHaveLength(64)
  expect(plan[63]).toEqual(task)
  expect(
    sameAlarms(
      plan,
      plan.map((x) => ({ ...x })),
    ),
  ).toBe(true)
  expect(
    sameAlarms(
      plan,
      plan.map((x) => ({ ...x, title: 'Changed' })),
    ),
  ).toBe(false)
})
it('schedules every reminder for a habit and stops the rest after the goal', () => {
  const now = new Date(2026, 11, 12, 8).getTime()
  const data = fresh(now)
  data.habits = [
    {
      name: 'Practice',
      id: 'h',
      start: '2026-12-12',
      end: '2026-12-12',
      goal: 1,
      section: 'Others',
      unit: '',
      days: [6],
      logs: {},
      color: 'blue',
      icon: '🎹',
      reminder: '09:00',
      reminders: ['09:00', '18:00'],
    },
  ]
  expect(alarms(data, now).map((a) => new Date(a.when).getHours())).toEqual([9, 18])
  data.habits[0].logs['2026-12-12'] = 1
  expect(alarms(data, now)).toEqual([])
})
it('snoozes a notification without changing the due date and ignores stale actions', () => {
  const now = new Date(2026, 11, 12, 8).getTime()
  const data = fresh(now)
  data.tasks = [{ ...blankTask(now, 'inbox', '2026-12-12'), title: 'Read', time: '09:00', reminder: 5 }]
  const { taskId, when } = alarms(data, now)[0]
  data.tasks = reminderAction(data, taskId!, when, 'snooze', when)!.save!.tasks!
  expect(data.tasks[0].time).toBe('09:00')
  expect(alarms(data, when)[0].when).toBe(when + 600000)
  expect(reminderAction(data, taskId!, when, 'complete', when)).toBeNull()
  expect(
    reminderAction(data, taskId!, when + 600000, 'complete', when + 600000)?.save?.tasks?.[0].completed,
  ).toBe(when + 600000)
})

it('merges overlapping habit reminders, stops at midnight and cancels nudges once done', () => {
  const now = new Date(2026, 11, 12, 8).getTime()
  const data = fresh(now)
  data.habits = [
    {
      name: 'Practice',
      id: 'h',
      start: '2026-12-12',
      end: '2026-12-12',
      goal: 1,
      section: 'Others',
      unit: '',
      days: [],
      logs: {},
      color: 'blue',
      icon: '🎹',
      reminder: '09:00',
      reminders: ['09:00', '09:05', '23:55'],
      constant: true,
    },
  ]
  expect(alarms(data, now).map((a) => (a.when - now) / 60000)).toEqual([60, 65, 70, 75, 80, 955])
  data.habits[0].logs['2026-12-12'] = 1
  expect(alarms(data, now)).toEqual([])
})
