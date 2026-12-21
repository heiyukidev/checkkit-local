import { describe, expect, it } from 'vitest'
import { occurs, shift } from './calendarDates'
import { blankTask, toggleTask, type Task } from './model'
import { fallsOn, lengthOf, moveTo, nextAfter, undated, withRepeat } from './recurrence'

const now = new Date(2026, 11, 12, 22, 0).getTime()
const task = (over: Partial<Task>): Task => ({ ...blankTask(now), id: 't', ...over })
/** The dates of the first `n` tasks a series gets by ticking each one off as it comes. */
function chain(first: Task, n: number) {
  let tasks = [first]
  for (let i = 1; i < n; i++) tasks = toggleTask(tasks, tasks[0], now + i)
  return tasks.map((t) => t.date).reverse()
}
/** The first day after its own that the calendar shows the open task again. */
function firstProjected(t: Task) {
  for (let d = shift(t.date!, 1); d < '2030-01-01'; d = shift(d, 1))
    if (occurs(t, d) === 'repeat') return d
}

describe('repeats', () => {
  it('comes back on the 31st after a short month, ticked off or on the calendar', () => {
    const rent = task({ date: '2027-01-31', repeat: 'monthly' })
    expect(chain(rent, 4)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
    const [feb] = toggleTask([rent], rent, now)
    expect(feb).toMatchObject({ date: '2027-02-28', anchor: '2027-01-31' })
    expect(occurs(feb, '2027-03-28')).toBeNull()
    expect(occurs(feb, '2027-03-31')).toBe('repeat')
    const leap = task({ date: '2024-02-29', repeat: 'yearly' })
    expect(chain(leap, 5)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ])
  })
  it('repeats every n days, weeks, months or years', () => {
    const every3 = task({ date: '2026-12-12', repeat: 'daily', interval: 3 })
    expect(chain(every3, 3)).toEqual(['2026-12-12', '2026-12-15', '2026-12-18'])
    expect(fallsOn(every3, '2026-12-14')).toBe(false)
    expect(fallsOn(every3, '2026-12-21')).toBe(true)
    const fortnight = task({ date: '2026-12-14', repeat: 'weekly', interval: 2 })
    expect(chain(fortnight, 3)).toEqual(['2026-12-14', '2026-12-28', '2027-01-11'])
    expect(fallsOn(fortnight, '2026-12-21')).toBe(false)
    const quarter = task({ date: '2026-11-30', repeat: 'monthly', interval: 3 })
    expect(chain(quarter, 4)).toEqual(['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30'])
    const twoYears = task({ date: '2026-03-01', repeat: 'yearly', interval: 2 })
    expect(nextAfter(twoYears, '2026-03-01')).toBe('2028-03-01')
    expect(fallsOn(twoYears, '2027-03-01')).toBe(false)
  })
  it('shows on the calendar the same next day that ticking off creates', () => {
    for (const t of [
      task({ date: '2027-01-31', repeat: 'monthly' }),
      task({ date: '2026-12-12', repeat: 'daily', interval: 3 }),
      task({ date: '2026-12-14', repeat: 'weekly', interval: 2 }),
      task({ date: '2026-12-11', repeat: 'weekdays' }),
      task({ date: '2026-11-30', repeat: 'monthly', interval: 3 }),
      task({ date: '2024-02-29', repeat: 'yearly' }),
    ]) {
      const [next] = toggleTask([t], t, now)
      expect(firstProjected(t), `${t.repeat} ${t.interval ?? 1}`).toBe(next.date)
    }
  })
  it('restarts from a new date, and picking the same rule keeps where it started', () => {
    const feb = task({ date: '2027-02-28', repeat: 'monthly', anchor: '2027-01-31' })
    expect(moveTo(feb, '2027-02-27').anchor).toBeUndefined()
    expect(moveTo(feb, '2027-02-28', '09:00').anchor).toBe('2027-01-31')
    expect(withRepeat(feb, 'monthly').anchor).toBe('2027-01-31')
    expect(withRepeat(feb, 'monthly', 2)).toMatchObject({ interval: 2 })
    expect(withRepeat(feb, 'monthly', 2)).not.toHaveProperty('anchor')
    expect(withRepeat({ ...feb, interval: 2 }, 'weekly')).not.toHaveProperty('interval')
    expect(withRepeat(feb, 'weekdays', 3)).not.toHaveProperty('interval')
  })
})

describe('spans', () => {
  const late = task({ date: '2026-12-12', time: '22:00', endDate: '2026-12-13', endTime: '01:00' })
  it('measures a length across midnight and days', () => {
    expect(lengthOf(late)).toBe(180)
    expect(lengthOf({ ...late, endDate: undefined })).toBe(180)
    expect(lengthOf({ ...late, endDate: '2026-12-15' })).toBe(2 * 1440 + 180)
    expect(lengthOf({ ...late, endTime: undefined })).toBeNull()
  })
  it('moves a task keeping its length, overnight or not, and its all-day span', () => {
    expect(moveTo(late, '2026-12-20')).toMatchObject({
      date: '2026-12-20',
      time: '22:00',
      endDate: '2026-12-21',
      endTime: '01:00',
    })
    expect(moveTo(late, '2026-12-12', '20:00')).toMatchObject({
      endDate: '2026-12-12',
      endTime: '23:00',
    })
    expect(moveTo(late, '2026-12-12', '23:30')).toMatchObject({
      endDate: '2026-12-13',
      endTime: '02:30',
    })
    const trip = task({ date: '2026-12-14', endDate: '2026-12-16' })
    expect(moveTo(trip, '2027-01-30')).toMatchObject({ date: '2027-01-30', endDate: '2027-02-01' })
    const allDay = moveTo(late, '2026-12-12', null)
    expect(allDay).not.toHaveProperty('endDate')
    expect(allDay).not.toHaveProperty('endTime')
    const week = task({ date: '2026-12-14', time: '09:00', endDate: '2026-12-16', endTime: '17:00' })
    const days = moveTo(week, '2026-12-14', null)
    expect(days).toMatchObject({ time: null, endDate: '2026-12-16' })
    expect(days).not.toHaveProperty('endTime')
  })
  it('takes everything that hangs off the date when the date goes', () => {
    const t = undated(
      task({ ...late, reminder: 0, repeat: 'monthly', interval: 2, anchor: '2026-11-30' }),
    )
    expect(t).toMatchObject({ date: null, time: null, reminder: null, repeat: 'none' })
    for (const k of ['endDate', 'endTime', 'interval', 'anchor']) expect(t).not.toHaveProperty(k)
  })
})
