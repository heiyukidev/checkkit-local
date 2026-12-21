import { describe, expect, it } from 'vitest'
import { entriesOn, predecessorIds } from './calendarDates'
import { fresh } from './initial'
import { blankTask, toggleTask, type Task } from './model'
import { moveTo } from './recurrence'
import { alarms, reminderAction } from './reminders'

// Saturday 12 December 2026, 08:00.
const now = new Date(2026, 11, 12, 8).getTime()
const all = { filter: '', completed: true }
const open = { filter: '', completed: false }
const daily = (): Task => ({
  ...blankTask(now, 'inbox', '2026-12-12'),
  id: 'a',
  title: 'Stretch',
  repeat: 'daily',
  time: '09:00',
  reminder: 0,
})
/** Ticks the daily task off, which hands its series to a successor on the 13th, then reopens it. */
function reopened() {
  const done = toggleTask([daily()], daily(), now)
  const a = done.find((t) => t.id === 'a')!
  const tasks = toggleTask(done, a, now + 1)
  const b = tasks.find((t) => t.successorOf === 'a')!
  return { tasks, a: tasks.find((t) => t.id === 'a')!, b }
}
const shownOn = (tasks: Task[], d: string, o = all) =>
  entriesOn(tasks, d, { ...o, succeeded: predecessorIds(tasks) }).map(
    (e) => `${e.task.id === 'a' ? 'a' : 'b'}:${e.kind}`,
  )

describe('a reopened repeating task whose successor already exists', () => {
  it('shows once on its own day and leaves later days to the successor', () => {
    const { tasks, a, b } = reopened()
    expect(a.completed).toBeNull()
    expect(b.date).toBe('2026-12-13')
    expect(shownOn(tasks, '2026-12-12')).toEqual(['a:due'])
    expect(shownOn(tasks, '2026-12-13')).toEqual(['b:due'])
    expect(shownOn(tasks, '2026-12-14')).toEqual(['b:repeat'])
    expect(shownOn(tasks, '2027-01-20')).toEqual(['b:repeat'])
  })

  it('stays a single instance after the successor is done and hidden, or filtered out', () => {
    const { tasks, b } = reopened()
    const later = toggleTask(tasks, b, now + 2)
    // The successor is done and its own successor carries the series on the 14th.
    expect(shownOn(later, '2026-12-14', open)).toEqual(['b:due'])
    expect(shownOn(later, '2026-12-15', open)).toEqual(['b:repeat'])
    const moved = tasks.map((t) => (t.id === b.id ? { ...t, list: 'work' } : t))
    expect(shownOn(moved, '2026-12-14', { filter: 'list:inbox', completed: true })).toEqual([])
    expect(shownOn(moved, '2026-12-14', { filter: 'list:work', completed: true })).toEqual(['b:repeat'])
  })

  it('leaves days the successor was moved past empty', () => {
    const { tasks, b } = reopened()
    const moved = tasks.map((t) => (t.id === b.id ? moveTo(t, '2026-12-20') : t))
    for (const d of ['2026-12-13', '2026-12-15', '2026-12-19']) expect(shownOn(moved, d)).toEqual([])
    expect(shownOn(moved, '2026-12-20')).toEqual(['b:due'])
    expect(shownOn(moved, '2026-12-21')).toEqual(['b:repeat'])
  })

  it('carries the series again once the successor is trashed', () => {
    const { tasks, b } = reopened()
    const trashed = tasks.map((t) => (t.id === b.id ? { ...t, deleted: now + 2 } : t))
    expect(shownOn(trashed, '2026-12-13')).toEqual(['a:repeat'])
    expect(shownOn(trashed, '2026-12-14')).toEqual(['a:repeat'])
  })

  it('rings once for each instance, and completing the reopened one from its alert adds no second successor', () => {
    const { tasks, a, b } = reopened()
    const data = { ...fresh(now), tasks }
    const rings = alarms(data, now)
    expect(rings.map((r) => [r.taskId, r.when])).toEqual([
      ['a', new Date(2026, 11, 12, 9).getTime()],
      [b.id, new Date(2026, 11, 13, 9).getTime()],
    ])
    const patch = reminderAction(data, 'a', rings[0].when, 'complete', now + 3)
    const after = patch!.save!.tasks!
    expect(after).toHaveLength(2)
    expect(after.find((t) => t.id === 'a')!.completed).toBe(now + 3)
    expect(after.filter((t) => t.successorOf === 'a')).toEqual([b])
    expect(alarms({ ...data, tasks: after }, now).map((r) => r.taskId)).toEqual([b.id])
  })
})
