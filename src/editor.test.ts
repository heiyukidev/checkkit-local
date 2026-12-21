import { readFileSync } from 'node:fs'
import { View } from 'effect/ui'
import { describe, expect, it } from 'vitest'
import { applyPatch } from './app'
import { DISMISS, editor, fileName, submitQuick, withDate, withTime } from './editor'
import { uid, blankTask, type List, type Model, type Msg, type Patch, type Task } from './model'
import { ui, type Node } from './ui'

// Saturday 12 December 2026, 22:00 local time.
const now = new Date(2026, 11, 12, 22, 0).getTime()
const lists: List[] = [
  { id: 'inbox', name: 'Inbox', icon: '', color: '#4772fa', sections: [] },
  { id: 'work', name: 'Work', icon: '💼', color: '#4772fa', sections: [] },
  {
    id: 'welcome',
    name: 'Welcome',
    icon: '👋',
    color: '#4772fa',
    sections: ['Getting Started', 'Key Features'],
  },
]
const milk: Task = {
  ...blankTask(now - 1000, 'welcome'),
  id: 'milk',
  title: 'Buy milk',
  section: 'Getting Started',
  date: '2026-12-13',
  time: '09:00',
  reminder: 0,
}

function model(over: Partial<Model> = {}, tasks: Task[] = [milk]): Model {
  return {
    data: {
      version: 1,
      onboarded: true,
      tasks,
      lists,
      tags: ['home'],
      habits: [],
      countdowns: [],
      timer: { mode: 'pomo', duration: 1500, started: null, elapsed: 0, label: 'Focus', history: [] },
      prefs: {
        theme: 'dark',
        accent: '#4772fa',
        tabs: ['tasks'],
        weekStart: 0,
        showCompleted: true,
        showHabit: true,
        time24: false,
        name: 'Checkkit',
      },
    },
    now,
    dark: true,
    tab: 'tasks',
    list: 'welcome',
    date: '2026-12-12',
    drawer: false,
    editor: null,
    quick: false,
    panel: '',
    fields: {},
    collapsed: [],
    error: '',
    width: 411,
    height: 802,
    ...over,
  }
}
const detail = (task: Task = milk, tasks: Task[] = [task]) =>
  model({ editor: task, quick: false }, tasks)
const quick = (over: Partial<Task> = {}) =>
  model({ editor: { ...blankTask(now, 'inbox', '2026-12-12'), ...over }, quick: true, list: 'today' }, [
    milk,
  ])

// Patches go through the app's own reducer: fieldsPatch into fields, save into Data, the rest into Model.
const apply = (m: Model, p: Patch): Model => applyPatch(m, p)
const helper = (
  View as unknown as { makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0] }
).makeHelper({}, undefined)
const render = (m: Model) => editor(ui(helper, m))
type El = Extract<Node, { _tag: 'Element' }>
const elements = (m: Model) => [...View.nodes(render(m))].filter((n): n is El => n._tag === 'Element')
function find(m: Model, id: string): El {
  const found = elements(m).find((n) => n.attrs.id === id)
  if (!found)
    throw new Error(
      `No element ${id} in ${m.panel || 'main'}: ${elements(m)
        .map((n) => n.attrs.id)
        .filter(Boolean)
        .join(', ')}`,
    )
  return found
}
const patchOf = (m: Model, id: string, event = 'press') => (find(m, id).handlers[event] as Msg).patch
const press = (m: Model, id: string) => apply(m, patchOf(m, id))
const submit = (m: Model, id: string) => apply(m, patchOf(m, id, 'submit'))
const type = (m: Model, id: string, value: string) =>
  apply(m, (find(m, id).handlers.change as (v: unknown) => Msg)(value).patch)
const text = (m: Model) => View.textOf(render(m))
const task = (m: Model, id: string) => m.data.tasks.find((t) => t.id === id)!

describe('quick add', () => {
  it('shows the reference sheet: title, description and the toolbar', () => {
    const m = quick()
    expect(find(m, 'What would you like to do?').props).toMatchObject({ value: '', autoFocus: true })
    expect(find(m, 'Description').props.multiline).toBe(true)
    expect(text(m)).toContain('Today')
    for (const id of ['Date', 'Priority', 'Tags', 'List', 'More', 'Add task']) find(m, id)
    expect(elements(m).some((n) => n.attrs.id === 'Dictate task')).toBe(false)
    expect(find(m, 'Add task').props.disabled).toBe(true)
    expect(find(quick({ title: 'Read' }), 'Add task').props.disabled).toBe(false)
  })
  it('previews smart recognition on the chip while typing', () => {
    const m = type(quick(), 'What would you like to do?', 'Buy milk tomorrow at 9am')
    expect(m.editor?.title).toBe('Buy milk tomorrow at 9am')
    expect(text(m)).toContain('Tomorrow, 9:00AM')
    expect(m.data.tasks).toHaveLength(1)
  })
  it('adds the parsed task and closes the composer', () => {
    let m = type(quick(), 'What would you like to do?', 'Buy milk tomorrow at 9am !1 #health')
    m = type(m, 'Description', '2 litres')
    m = submit(m, 'What would you like to do?')
    const added = m.data.tasks[0]
    expect(added).toMatchObject({
      title: 'Buy milk',
      notes: '2 litres',
      date: '2026-12-13',
      time: '09:00',
      reminder: 0,
      priority: 3,
      tags: ['health'],
      list: 'inbox',
      created: now,
    })
    expect(added.id).not.toBe('milk')
    expect(m.data.tags).toEqual(['home', 'health'])
    expect(m.editor).toBeNull()
    expect(m.data.tasks).toHaveLength(2)
  })
  it('moves to a list typed with ^ and resets its section', () => {
    const m = submit(
      type(quick({ section: 'x' }), 'What would you like to do?', 'Report ^work'),
      'What would you like to do?',
    )
    expect(m.data.tasks[0]).toMatchObject({ title: 'Report', list: 'work', section: '' })
  })
  it('ignores an empty title', () => {
    const m = quick({ title: '   ' })
    expect(patchOf(m, 'Add task')).toEqual({})
    expect(submitQuick(quick({ title: '#tag' }))).toEqual({})
  })
  it('dismisses with the exact patch and saves nothing', () => {
    const m = quick({ title: 'Draft' })
    expect(patchOf(m, 'Dismiss')).toEqual(DISMISS)
    expect(press(m, 'Dismiss').data).toBe(m.data)
  })
  it('keeps picker edits on the draft until it is added', () => {
    let m = press(quick({ title: 'Plan' }), 'Priority')
    expect(m.panel).toBe('editor/priority')
    expect(text(m)).toContain('High PriorityMedium PriorityLow PriorityNo Priority')
    find(m, 'What would you like to do?')
    expect(press(m, 'Close priority').panel).toBe('')
    m = press(m, 'Priority 2')
    expect(m).toMatchObject({ panel: '', editor: { priority: 2 } })
    expect(m.data.tasks).toEqual([milk])
  })
  it('lets a pick by hand win over words recognised in the title', () => {
    let m = type(quick(), 'What would you like to do?', 'Buy milk tomorrow !1 ^work')
    expect(text(m)).toContain('Tomorrow')
    m = press(m, 'Date')
    expect(m.editor).toMatchObject({ title: 'Buy milk', date: '2026-12-13', priority: 3, list: 'work' })
    m = press(press(m, 'Day 2026-12-20'), 'Done')
    expect(text(m)).toContain('Dec 20')
    m = press(press(m, 'Priority'), 'Priority 1')
    m = press(press(m, 'List'), 'List inbox')
    m = press(m, 'Add task')
    expect(m.data.tasks[0]).toMatchObject({
      title: 'Buy milk',
      date: '2026-12-20',
      priority: 1,
      list: 'inbox',
    })
  })
  it('cancels the date sheet back to the recognised date', () => {
    let m = press(type(quick(), 'What would you like to do?', 'Call mum tomorrow'), 'Date')
    m = press(press(m, 'Day 2026-12-24'), 'Cancel')
    expect(m.editor).toMatchObject({ title: 'Call mum', date: '2026-12-13' })
  })
  it('reaches reminder, repeat and attach from the more menu', () => {
    let m = press(quick({ title: 'Plan', date: null }), 'More')
    expect(m.panel).toBe('editor/menu')
    expect(patchOf(m, 'Attach file')).toMatchObject({ action: 'attach' })
    m = press(m, 'Reminder')
    expect(m.panel).toBe('editor/reminder')
    m = press(m, 'Reminder -540')
    expect(m).toMatchObject({ panel: 'editor/menu', editor: { reminder: -540, date: '2026-12-12' } })
  })
})

describe('detail', () => {
  it('shows the reference sheet: list, date line, title and toolbar', () => {
    const m = detail()
    const t = text(m)
    expect(t).toContain('Welcome')
    expect(t).toContain('Tomorrow, Dec 13, 9:00AM')
    expect(find(m, 'Title').props.value).toBe('Buy milk')
    for (const id of [
      'List',
      'Priority',
      'More',
      'Complete',
      'Date',
      'Tags',
      'Turn into checklist',
      'Attach file',
    ])
      find(m, id)
    expect(patchOf(m, 'Attach file')).toEqual({ action: 'attach' })
  })
  it('saves each edit as it happens', () => {
    let m = type(detail(), 'Title', 'Buy oat milk')
    m = type(m, 'Description', 'The barista one')
    expect(task(m, 'milk')).toMatchObject({ title: 'Buy oat milk', notes: 'The barista one' })
    expect(m.editor).toEqual(task(m, 'milk'))
    expect(patchOf(m, 'Dismiss')).toEqual(DISMISS)
  })
  it('completes and reopens, and a repeating task gets its next one', () => {
    let m = press(detail(), 'Complete')
    expect(task(m, 'milk').completed).toBe(now)
    expect(m.editor?.completed).toBe(now)
    m = press(m, 'Complete')
    expect(task(m, 'milk').completed).toBeNull()
    const weekly = { ...milk, repeat: 'weekly' as const }
    m = press(detail(weekly), 'Complete')
    expect(m.data.tasks).toHaveLength(2)
    expect(m.data.tasks.find((t) => t.successorOf === 'milk')).toMatchObject({
      date: '2026-12-20',
      completed: null,
    })
  })
  it('sets priority from the flag', () => {
    const m = press(press(detail(), 'Priority'), 'Priority 3')
    expect(task(m, 'milk').priority).toBe(3)
    expect(m.panel).toBe('')
  })
  it('picks a day, pages months, and keeps the time', () => {
    let m = press(detail(), 'Date')
    expect(m.panel).toBe('editor/date')
    m = press(m, 'Day 2026-12-20')
    expect(task(m, 'milk')).toMatchObject({ date: '2026-12-20', time: '09:00' })
    m = press(m, 'Next month')
    expect(m.fields['editor.month']).toBe('2027-01')
    m = press(m, 'Day 2027-01-04')
    expect(task(m, 'milk').date).toBe('2027-01-04')
    m = press(m, 'Tomorrow')
    expect(task(m, 'milk').date).toBe('2026-12-13')
    expect(find(m, 'Day 2026-12-13')).toBeDefined()
    m = press(m, 'Done')
    expect(m).toMatchObject({ panel: '', fields: { 'editor.month': '' } })
  })
  it('sets time, duration, reminder and repeat from the date panel and comes back to it', () => {
    let m = press(press(detail({ ...milk, time: null, reminder: null }), 'Date'), 'Time')
    expect(m.panel).toBe('editor/time')
    m = press(press(m, 'PM'), 'Hour 14')
    expect(task(m, 'milk').time).toBeNull()
    m = press(press(m, 'Minute 30'), 'OK')
    expect(task(m, 'milk')).toMatchObject({ time: '14:30', reminder: 0 })
    m = press(press(m, 'Tab Duration'), 'Duration 1h')
    expect(task(m, 'milk')).toMatchObject({ endTime: '15:30', endDate: '2026-12-13' })
    m = type(press(press(m, 'Start'), 'Type time'), 'Type a time, like 9:30pm', '9pm')
    m = submit(m, 'Type a time, like 9:30pm')
    expect(task(m, 'milk')).toMatchObject({ time: '21:00', endTime: '22:00' })
    m = press(m, 'Tab Date')
    expect(m.panel).toBe('editor/date')
    m = press(press(m, 'Reminder'), 'Reminder 30')
    expect(m.panel).toBe('editor/date')
    expect(task(m, 'milk').reminder).toBe(30)
    m = press(press(m, 'Repeat'), 'Repeat weekdays')
    expect(task(m, 'milk').repeat).toBe('weekdays')
    expect(text(m)).toContain('Weekdays (Mon - Fri)')
    m = press(m, 'Clear date')
    expect(task(m, 'milk')).toMatchObject({ date: null, time: null, reminder: null, repeat: 'none' })
    expect(task(m, 'milk').endTime).toBeUndefined()
    expect(m.panel).toBe('')
  })
  it('puts back what the date sheet opened with when it is cancelled', () => {
    let m = press(detail({ ...milk, endDate: '2026-12-13', endTime: '10:00' }), 'Date')
    m = press(m, 'Day 2026-12-24')
    m = press(press(m, 'Repeat'), 'Repeat daily')
    m = press(m, 'Clear Time')
    expect(task(m, 'milk')).toMatchObject({ date: '2026-12-24', time: null, repeat: 'daily' })
    m = press(m, 'Cancel')
    expect(m.panel).toBe('')
    expect(task(m, 'milk')).toEqual({ ...milk, endDate: '2026-12-13', endTime: '10:00' })
    expect(m.editor).toEqual(task(m, 'milk'))
  })
  it('puts back an all-day span and a custom repeat when the date sheet is cancelled', () => {
    const trip = { ...milk, time: null, endDate: '2026-12-15', repeat: 'weekly' as const, interval: 2 }
    let m = press(detail(trip), 'Date')
    m = press(m, 'Day 2026-12-24')
    expect(task(m, 'milk')).toMatchObject({ date: '2026-12-24', endDate: '2026-12-26' })
    m = press(press(m, 'Repeat'), 'Repeat daily')
    expect(task(m, 'milk')).not.toHaveProperty('interval')
    m = press(m, 'Cancel')
    expect(task(m, 'milk')).toEqual(trip)
  })
  it('keeps a span and an overnight length when the date or time changes', () => {
    const late = { ...milk, time: '22:00', endDate: '2026-12-14', endTime: '01:00' }
    expect(withDate(late, '2026-12-20')).toMatchObject({ endDate: '2026-12-21', endTime: '01:00' })
    expect(withTime(late, '23:00', now)).toMatchObject({ endDate: '2026-12-14', endTime: '02:00' })
    expect(withTime(late, '20:00', now)).toMatchObject({ endDate: '2026-12-13', endTime: '23:00' })
    expect(withTime(late, null, now)).not.toHaveProperty('endDate')
    const conference = { ...milk, endDate: '2026-12-15', endTime: '17:00' }
    expect(withTime(conference, null, now)).toMatchObject({ time: null, endDate: '2026-12-15' })
    expect(withTime(conference, null, now)).not.toHaveProperty('endTime')
    const trip = { ...milk, time: null, endDate: '2026-12-16' }
    expect(withDate(trip, '2026-12-30')).toMatchObject({ date: '2026-12-30', endDate: '2027-01-02' })
    let m = press(press(detail(late), 'Date'), 'Day 2026-12-24')
    expect(task(m, 'milk')).toMatchObject({
      date: '2026-12-24',
      endDate: '2026-12-25',
      endTime: '01:00',
    })
    m = press(press(press(m, 'Time'), 'Hour 23'), 'OK')
    expect(task(m, 'milk')).toMatchObject({ time: '23:00', endDate: '2026-12-25', endTime: '02:00' })
  })
  it('sets a custom repeat from the repeat sheet', () => {
    let m = press(press(detail(), 'Date'), 'Repeat')
    m = type(m, 'Every 3 days, 2 weeks…', 'soon')
    expect(text(m)).toContain('Not a repeat yet')
    m = type(m, 'Every 3 days, 2 weeks…', 'every 2 weeks')
    m = submit(m, 'Every 3 days, 2 weeks…')
    expect(task(m, 'milk')).toMatchObject({ repeat: 'weekly', interval: 2 })
    expect(m.panel).toBe('editor/date')
    expect(text(m)).toContain('Every 2 weeks (Sun)')
    m = press(m, 'Repeat')
    expect(text(m)).toContain('Every 2 weeks (Sun)')
    m = press(m, 'Repeat weekly')
    expect(task(m, 'milk').repeat).toBe('weekly')
    expect(task(m, 'milk')).not.toHaveProperty('interval')
    m = press(press(m, 'Repeat'), 'Repeat none')
    expect(task(m, 'milk').repeat).toBe('none')
  })
  it('adds a task that repeats every few days from quick add', () => {
    const added = apply(
      quick({ title: 'Water plants every 3 days' }),
      submitQuick(quick({ title: 'Water plants every 3 days' })),
    )
    expect(added.data.tasks[0]).toMatchObject({
      title: 'Water plants',
      repeat: 'daily',
      interval: 3,
      date: '2026-12-12',
    })
  })
  it('sets tomorrow morning in one tap', () => {
    const m = press(
      press(detail({ ...milk, date: null, time: null, reminder: null }), 'Date'),
      'Tomorrow Morning',
    )
    expect(task(m, 'milk')).toMatchObject({ date: '2026-12-13', time: '09:00', reminder: 0 })
    expect(m.panel).toBe('editor/date')
  })
  it('sets an end time from the Duration tab', () => {
    let m = press(press(detail(), 'Date'), 'Tab Duration')
    expect(m.panel).toBe('editor/duration')
    expect(text(m)).toContain('Tomorrow, Dec 13, 9:00AM')
    m = press(m, 'End')
    expect(m.panel).toBe('editor/time')
    expect(text(m)).toContain('End time')
    m = press(press(m, 'Hour 11'), 'OK')
    expect(task(m, 'milk')).toMatchObject({ time: '09:00', endTime: '11:00', endDate: '2026-12-13' })
    m = press(press(press(m, 'End'), 'Hour 1'), 'OK')
    expect(task(m, 'milk')).toMatchObject({ endTime: '01:00', endDate: '2026-12-14' })
    m = press(m, 'Duration 30m')
    expect(task(m, 'milk')).toMatchObject({ endTime: '09:30', endDate: '2026-12-13' })
    m = press(m, 'Tab Date')
    expect(m.panel).toBe('editor/date')
    expect(text(m)).toContain('9:00AM - 9:30AM')
    m = press(m, 'Done')
    expect(m).toMatchObject({ panel: '', fields: { 'editor.undo': '' } })
  })
  it('offers all-day reminders anchored at midnight and takes custom minutes', () => {
    let m = press(detail({ ...milk, time: null, reminder: null }), 'Date')
    m = press(m, 'Reminder')
    const t = text(m)
    expect(t).toContain('On the day (9:00AM)')
    expect(t).toContain('1 day early (9:00AM)')
    expect(t).toContain('1 week early (9:00AM)')
    m = type(m, 'Minutes before', '12x0')
    expect(m.fields['editor.custom']).toBe('120')
    m = submit(m, 'Minutes before')
    expect(task(m, 'milk').reminder).toBe(120)
  })
  it('turns an all-day reminder into an on-time one when a time is set, and back', () => {
    const allDay = { ...milk, time: null, reminder: -540 }
    expect(withTime(allDay, '08:00', now)).toMatchObject({ time: '08:00', reminder: 0 })
    expect(withTime(milk, null, now)).toMatchObject({ time: null, reminder: -540 })
    expect(withTime({ ...milk, reminder: null }, null, now).reminder).toBeNull()
  })
  it('adds, creates and removes tags', () => {
    let m = press(detail(), 'Tags')
    expect(m.panel).toBe('editor/tags')
    m = press(m, 'Tag home')
    expect(task(m, 'milk').tags).toEqual(['home'])
    m = type(m, 'Add or search tags', '#Errands run')
    m = submit(m, 'Add or search tags')
    expect(task(m, 'milk').tags).toEqual(['home', 'Errands-run'])
    expect(m.data.tags).toEqual(['home', 'Errands-run'])
    expect(m.fields['editor.tag']).toBe('')
    m = press(m, 'Tag home')
    expect(task(m, 'milk').tags).toEqual(['Errands-run'])
  })
  it('moves to a list or a section, taking subtasks along', () => {
    const sub: Task = { ...blankTask(now, 'welcome'), id: 'sub', title: 'Check date', parent: 'milk' }
    let m = press(detail(milk, [milk, sub]), 'List')
    expect(m.panel).toBe('editor/list')
    m = press(m, 'Section welcome Key Features')
    expect(task(m, 'milk')).toMatchObject({ list: 'welcome', section: 'Key Features' })
    m = press(press(m, 'List'), 'List work')
    expect(task(m, 'milk')).toMatchObject({ list: 'work', section: '' })
    expect(task(m, 'sub')).toMatchObject({ list: 'work', section: '' })
    expect(text(m)).toContain('Work')
  })
  it('switches the description to a checklist and back', () => {
    let m = press(detail({ ...milk, notes: 'eggs\n\nflour' }), 'Turn into checklist')
    const checks = task(m, 'milk').checks
    expect(checks.map((c) => c.title)).toEqual(['eggs', 'flour'])
    expect(task(m, 'milk').notes).toBe('')
    m = press(m, `Toggle check ${checks[0].id}`)
    expect(task(m, 'milk').checks[0].done).toBe(true)
    m = type(m, `Check ${checks[1].id}`, 'rye flour')
    m = type(m, 'Add item', 'butter')
    m = submit(m, 'Add item')
    expect(task(m, 'milk').checks.map((c) => c.title)).toEqual(['eggs', 'rye flour', 'butter'])
    m = submit(m, `Check ${checks[0].id}`)
    expect(task(m, 'milk').checks).toHaveLength(4)
    expect(task(m, 'milk').checks[1].title).toBe('')
    expect(m.fields['editor.focus']).toBe(task(m, 'milk').checks[1].id)
    m = press(m, `Delete check ${task(m, 'milk').checks[1].id}`)
    m = press(m, 'Turn checklist into text')
    expect(task(m, 'milk')).toMatchObject({ checks: [], notes: 'eggs\nrye flour\nbutter' })
  })
  it('adds, completes and opens subtasks, and returns to the parent', () => {
    let m = press(press(detail(), 'More'), 'Add subtask')
    expect(m).toMatchObject({ panel: '', fields: { 'editor.subOpen': '1' } })
    m = type(m, 'Add subtask', 'Check the date')
    m = submit(m, 'Add subtask')
    const sub = m.data.tasks.find((t) => t.parent === 'milk')!
    expect(sub).toMatchObject({ title: 'Check the date', list: 'welcome', section: 'Getting Started' })
    m = press(m, `Complete subtask ${sub.id}`)
    expect(task(m, sub.id).completed).toBe(now)
    m = press(m, `Open subtask ${sub.id}`)
    expect(m.editor?.id).toBe(sub.id)
    m = press(m, 'Parent task')
    expect(m.editor?.id).toBe('milk')
  })
  it('pins, converts to a note and duplicates', () => {
    let m = press(press(detail(), 'More'), 'Pin')
    expect(task(m, 'milk').pinned).toBe(true)
    expect(m.panel).toBe('')
    find(m, 'Unpin')
    m = press(press(m, 'More'), 'Convert to note')
    expect(task(m, 'milk').kind).toBe('note')
    expect(elements(m).some((n) => n.attrs.id === 'Complete')).toBe(false)
    m = press(press(m, 'More'), 'Duplicate')
    expect(m.data.tasks).toHaveLength(2)
    const [a, b] = m.data.tasks
    expect(a.title).toBe(b.title)
    expect(a.id).not.toBe(b.id)
    expect(m.editor?.id).toBe('milk')
  })
  it('moves to trash with its subtasks, restores, and deletes forever after a second tap', () => {
    const sub: Task = { ...blankTask(now, 'welcome'), id: 'sub', title: 'Check date', parent: 'milk' }
    let m = press(press(detail(milk, [milk, sub]), 'More'), 'Move to Trash')
    expect(m.editor).toBeNull()
    expect(m.data.tasks.every((t) => t.deleted === now)).toBe(true)
    expect(m.undo?.tasks).toEqual([milk, sub])
    m = press(press(apply(m, { editor: task(m, 'milk') }), 'More'), 'Restore')
    expect(m.data.tasks.every((t) => t.deleted === undefined)).toBe(true)
    m = apply(m, {
      editor: { ...task(m, 'milk'), deleted: now },
      save: { tasks: m.data.tasks.map((t) => ({ ...t, deleted: now })) },
    })
    m = press(press(m, 'More'), 'Delete forever')
    expect(m.data.tasks).toHaveLength(2)
    m = press(m, 'Tap again to delete forever')
    expect(m.data.tasks).toHaveLength(0)
    expect(m.editor).toBeNull()
  })
  it('lists attachments by their original name and previews them', () => {
    const file = '0b8f2c1e-1111-4222-8333-944445555666_receipt.pdf'
    const m = detail({ ...milk, attachments: [file] })
    expect(text(m)).toContain('receipt.pdf')
    expect(patchOf(m, `Open file ${file}`)).toEqual({ action: 'preview', file })
    expect(task(press(m, `Remove file ${file}`), 'milk').attachments).toEqual([])
    expect(fileName('plain.txt')).toBe('plain.txt')
  })
  it('shows an overdue date in red', () => {
    const m = detail({ ...milk, date: '2026-12-10' })
    const date = elements(m).find((n) => n.tag === 'text' && View.textOf(n).startsWith('Thu, Dec 10'))
    expect((date?.props.style as { color: string }).color).toBe('#f45b61')
  })
})

describe('panels', () => {
  const panels = ['date', 'duration', 'time', 'reminder', 'repeat', 'priority', 'tags', 'list', 'menu']
  it('names every panel editor/… and gives every control its own id', () => {
    for (const m of [detail(), quick({ title: 'x' })])
      for (const p of panels) {
        const at = { ...m, panel: 'editor/' + p }
        const ids = elements(at)
          .map((n) => n.attrs.id)
          .filter(Boolean)
        expect(new Set(ids).size, `${p} ${ids.join(',')}`).toBe(ids.length)
        find(
          at,
          p === 'priority' ? 'Close priority' : p === 'date' || p === 'duration' ? 'Cancel' : 'Back',
        )
      }
  })
  // The native host draws only the icons glyphs.ts exports; read it as text, since importing it loads React Native.
  const glyphs = new Set(
    [...readFileSync(new URL('./glyphs.ts', import.meta.url), 'utf8').matchAll(/as (\w+)\s*\}/g)].map(
      (g) => g[1],
    ),
  )
  it('gives siblings distinct keys and draws only icons the host has', () => {
    const sub: Task = { ...blankTask(now, 'welcome'), id: 'sub', title: 'Check date', parent: 'milk' }
    const full: Task = {
      ...milk,
      repeat: 'weekly',
      tags: ['home'],
      checks: [{ id: 'c1', title: 'eggs', done: false }],
      attachments: ['a.pdf'],
      pinned: true,
    }
    const missing = new Set<string>()
    for (const m of [
      detail(full, [full, sub]),
      detail({ ...sub, deleted: now }),
      quick({ title: 'x' }),
    ])
      for (const p of ['', ...panels])
        for (const node of elements({ ...m, panel: p && 'editor/' + p })) {
          const keys = node.children
            .filter((c): c is El => c._tag === 'Element' && c.elementKey !== undefined)
            .map((c) => c.tag + '[' + c.elementKey + ']')
          expect(new Set(keys).size, `${p} ${keys.join(',')}`).toBe(keys.length)
          if (node.tag === 'icon' && !glyphs.has(String(node.props.name)))
            missing.add(String(node.props.name))
        }
    expect([...missing], 'icons glyphs.ts does not export').toEqual([])
  })
  it('falls back to the main sheet for a panel it does not own', () => {
    find({ ...detail(), panel: 'restore' }, 'Title')
  })
  it('starts the calendar on the week start the person chose', () => {
    const m = press(detail(), 'Date')
    const monday = { ...m, data: { ...m.data, prefs: { ...m.data.prefs, weekStart: 1 as const } } }
    // 1 December 2026 is a Tuesday: two blank days before it from Sunday, one from Monday.
    const cells = (x: Model) =>
      elements(x).filter(
        (n) => String(n.attrs.id).startsWith('Blank ') || String(n.attrs.id).startsWith('Day '),
      )
    const lead = (x: Model) => cells(x).findIndex((n) => n.attrs.id === 'Day 2026-12-01')
    expect(text(m)).toContain('SunMonTueWedThuFriSat')
    expect(text(monday)).toContain('MonTueWedThuFriSatSun')
    expect(lead(m)).toBe(2)
    expect(lead(monday)).toBe(1)
    expect(cells(m)).toHaveLength(35)
    expect(text(m)).toContain('December')
    expect(text(m)).not.toContain('December 2026')
  })
})

describe('uid', () => {
  it('never repeats an id within one tick', () => {
    expect(uid([{ id: String(now) }, { id: `${now}-1` }], now)).toBe(`${now}-2`)
  })
})
it('saves custom schedule entries with Done without requiring the keyboard Return key', () => {
  let m = press(detail(), 'Date')
  m = press(type(press(press(m, 'Time'), 'Type time'), 'Type a time, like 9:30pm', '11:08am'), 'OK')
  expect(task(m, 'milk').time).toBe('11:08')
  m = press(type(press(m, 'Reminder'), 'Minutes before', '46'), 'Done')
  expect(task(m, 'milk').reminder).toBe(46)
  m = press(type(press(m, 'Repeat'), 'Every 3 days, 2 weeks…', 'every 3 weeks'), 'Done')
  expect(task(m, 'milk')).toMatchObject({ repeat: 'weekly', interval: 3 })
  expect(m.panel).toBe('editor/date')
})

it('tracks the dial angle, including individual minutes and both 24-hour rings', () => {
  const dial = (m: Model, x: number, y: number) =>
    apply(m, (find(m, 'Time dial').handlers.point as (event: unknown) => Msg)({ x, y }).patch)
  let m = detail()
  m.data.prefs.time24 = true
  m = press(press(m, 'Date'), 'Time')
  m = dial(m, 232, 128)
  m = dial(m, 231, 139)
  expect(press(m, 'OK').editor?.time).toBe('15:16')
  m = dial(press(m, 'Choose hours'), 192, 128)
  expect(press(m, 'OK').editor?.time).toBe('03:16')
  expect(press(m, 'Back').editor).toEqual(milk)
})
it('combines wheel edits and ignores invalid typed values until the user confirms', () => {
  let m = press(press(press(detail(), 'Date'), 'Time'), 'Use wheels')
  for (const [name, index] of [
    ['Hour', 12],
    ['Minute', 67],
    ['Period', 1],
  ] as const) {
    const event = find(m, name + ' wheel').handlers.settled as (n: number) => Msg
    m = apply(m, event(index * (name === 'Period' ? 36 : 42)).patch)
  }
  expect(task(m, 'milk')).toEqual(milk)
  expect(press(m, 'OK').editor?.time).toBe('12:07')
  m = type(press(m, 'Type time'), 'Type a time, like 9:30pm', '89:99')
  expect(press(m, 'OK').panel).toBe('editor/time')
  expect(press(m, 'Back').editor).toEqual(milk)
})
it('follows hour movement without switching units until release and remembers the wheels', () => {
  let m = press(press(detail(), 'Date'), 'Time')
  const point = (x: number, y: number, released: boolean) => {
    m = apply(m, (find(m, 'Time dial').handlers.point as (e: unknown) => Msg)({ x, y, released }).patch)
  }
  point(128, 232, false)
  expect(m.fields['editor.clock']).toBe('06:00')
  point(232, 128, true)
  expect(m.fields['editor.clock']).toBe('03:00')
  point(128, 232, true)
  expect(m.fields['editor.clock']).toBe('03:30')
  m = press(press(m, 'Use wheels'), 'Back')
  expect(m.editor).toEqual(milk)
  m = press(m, 'Time')
  expect(find(m, 'Minute wheel')).toBeDefined()
  m = press(press(m, 'Back'), 'Clear Reminder')
  expect(m.editor).toMatchObject({ time: '09:00', reminder: null })
  m = press(m, 'Clear Time')
  expect(m.editor?.time).toBeNull()
})

it('starts an empty picker at 9 AM and suggests an end one hour after the start', () => {
  const unset = press(press(detail({ ...milk, time: null, reminder: null }), 'Date'), 'Time')
  expect(press(unset, 'OK').editor?.time).toBe('09:00')
  const end = (time: string) =>
    press(press(press(detail({ ...milk, time }), 'Date'), 'Tab Duration'), 'End')
  expect(press(end('14:15'), 'OK').editor).toMatchObject({ endTime: '15:15', endDate: milk.date })
  const afternoon = end('14:00')
  const point = find(afternoon, 'Time dial').handlers.point as (event: unknown) => Msg
  const three = apply(afternoon, point({ x: 232, y: 128, released: true }).patch)
  expect(press(three, 'OK').editor?.endTime).toBe('15:00')
  expect(press(end('23:30'), 'OK').editor).toMatchObject({ endTime: '00:30', endDate: '2026-12-14' })
  expect(press(end('14:00'), 'Back').editor?.endTime).toBeUndefined()
})
