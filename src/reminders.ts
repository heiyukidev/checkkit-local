import { addDays, parseISO } from 'date-fns'
import type { Data } from './model'
import { tasksInOpenLists, day, toggleTask, type Patch, type Task } from './model'
import { habitDue } from './habits-logic'
export type Alarm = { id: string; when: number; title: string; taskId?: string }
function originalTime(t: Task) {
  return t.date && t.reminder != null
    ? parseISO(t.date + 'T' + (t.time || '00:00')).getTime() - 60000 * t.reminder
    : null
}
function reminderTime(t: Task) {
  const due = originalTime(t)
  return t.snooze?.original === due ? t.snooze.until : due
}
export function reminderAction(
  data: Data,
  id: string,
  when: number,
  action: string,
  now: number,
): Patch | null {
  const t = tasksInOpenLists(data).find((task) => task.id === id)
  if (!t || t.deleted || t.completed || reminderTime(t) !== when) return null
  if (action === 'complete') return { save: { tasks: toggleTask(data.tasks, t, now) } }
  if (action === 'snooze') {
    const snooze = { original: originalTime(t)!, until: now + 10 * 60000 }
    return { save: { tasks: data.tasks.map((task) => (task === t ? { ...task, snooze } : task)) } }
  }
  return { editor: t, panel: '', drawer: false, fields: {}, quick: false, tab: 'tasks' }
}
export function alarms(data: Data, now: number, since = now) {
  const result: Alarm[] = []
  if (data.prefs.reminders === false) return result
  function add(id: string, title: string, when: number, taskId?: string) {
    if (when > since)
      result.push({
        id: id + '-' + when + (data.prefs.sound === false ? '-silent' : ''),
        when,
        ...(taskId ? { taskId } : {}),
        title: data.prefs.titles === false ? 'Checkkit reminder' : title,
      })
  }
  for (const t of tasksInOpenLists(data))
    if (!t.deleted && !t.completed && t.date && t.reminder != null) {
      add('task-' + t.id, t.title, reminderTime(t)!, t.id)
    }
  const timer = data.timer
  if (timer.started !== null && timer.mode === 'pomo')
    add('focus', timer.label, timer.started + (timer.duration - timer.elapsed) * 1000)
  for (const h of data.habits)
    if (!h.archived && h.reminder) {
      for (let i = day(since) === day(now) ? 0 : -1; i < 60; i++) {
        const date = day(addDays(now, i))
        if (!habitDue(h, date, data.prefs.weekStart) || (h.logs[date] || 0) >= h.goal) continue
        const times = new Set<number>()
        for (const time of h.reminders ?? [h.reminder]) {
          const start = parseISO(date + 'T' + time).getTime()
          times.add(start)
          if (h.constant)
            for (const minutes of [5, 10, 15]) {
              const again = start + minutes * 60000
              if (day(again) === date) times.add(again)
            }
        }
        for (const time of times) add('habit-' + h.id, h.name, time)
      }
    }
  return result.sort((a, b) => a.when - b.when)
}

// Keep space for dated tasks and focus sessions when many habits repeat daily.
export function planNotifications(all: Alarm[], limit: number) {
  if (all.length <= limit) return all
  const reserved = new Set(
    all.filter((a) => !a.id.startsWith('habit-')).slice(0, Math.floor(limit / 2)),
  )
  let available = limit - reserved.size
  return all.filter((a) => reserved.has(a) || available-- > 0)
}
export function sameAlarms(left: Alarm[], right: Alarm[]) {
  return (
    left.length === right.length &&
    left.every((a, i) => a.id === right[i].id && a.title === right[i].title)
  )
}
