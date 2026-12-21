import { tags } from './hostTree'
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { View } from 'effect/ui'
import { applyPatch } from './app'
import { habitDetail, habitDue, habitRoute, habits } from './habits'
import {
  formatTime,
  frequencyLabel,
  habitForm,
  habitFromForm,
  monthStats,
  newHabitId,
  parseTime,
  streaks,
  weekOf,
} from './habits-logic'
import { categories, habitIcons, letterColor, quotes, templates } from './habits-templates'
import { habitArt, habitArtFor } from './habits-art'
import { fresh, initial } from './initial'
import { decodeNotebook } from './notebook'
import { blankTask, type Habit, type Model, type Msg, type Patch } from './model'
import { ui } from './ui'

const t0 = new Date(2026, 11, 12, 10, 0).getTime() // Saturday, December 12, 2026
const today = '2026-12-12'
const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'h',
  name: 'Read',
  icon: '📚',
  color: '#ffb38a',
  goal: 1,
  unit: 'Count',
  section: 'Others',
  start: '2026-11-01',
  days: [],
  logs: {},
  ...over,
})
const water = habit({
  id: 'water',
  name: 'Drink water',
  icon: '🥛',
  color: '#80f3cd',
  goal: 3,
  unit: 'Cup',
  logs: { [today]: 1 },
})
const rise = habit({
  id: 'rise',
  name: 'Early to rise',
  icon: '☀️',
  color: '#fee068',
  section: 'Morning',
  logs: { '2026-12-10': 1, '2026-12-11': 1 },
})

function model(over: Partial<Model> = {}, list: Habit[] = []): Model {
  const data = fresh(t0)
  return {
    ...initial({ ...data, onboarded: true, habits: list }, t0),
    tab: 'habits',
    date: today,
    ...over,
  }
}
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const render = (m: Model) => habits(ui(makeHelper({}, undefined), m))
const elements = (m: Model) =>
  [...View.nodes(render(m))].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const text = (m: Model) => View.textOf(render(m))
const has = (m: Model, id: string) => elements(m).some((n) => n.attrs.id === id)
function patchOf(m: Model, id: string, event = 'press'): Patch {
  const node = elements(m).find((n) => n.attrs.id === id)
  if (!node)
    throw new Error(
      `No "${id}" on screen; have: ${elements(m)
        .map((n) => n.attrs.id)
        .filter(Boolean)
        .join(', ')}`,
    )
  const handler = node.handlers[event] as { patch: Patch } | undefined
  if (!handler) throw new Error(`No ${event} on "${id}"`)
  return handler.patch
}
const tap = (m: Model, id: string, event = 'press') => applyPatch(m, patchOf(m, id, event))
function type(m: Model, id: string, value: string): Model {
  const handler = elements(m).find((n) => n.attrs.id === id)?.handlers.change as
    ((v: string) => { patch: Patch }) | undefined
  if (!handler) throw new Error(`No input "${id}"`)
  return applyPatch(m, handler(value).patch)
}
const saved = (m: Model, id: string) => m.data.habits.find((h) => h.id === id)!
const tickedIcons = (m: Model) =>
  elements(m)
    .filter(
      (n) =>
        String(n.attrs.id).startsWith('Icon ') &&
        [...View.nodes(n)].some(
          (k) => k._tag === 'Element' && k.tag === 'icon' && k.props.name === 'Check',
        ),
    )
    .map((n) => n.attrs.id)
const artOf = (m: Model) =>
  elements(m)
    .filter((n) => n.tag === 'icon' && n.props.name === 'HabitArt')
    .map((n) => String(n.props.art))

describe('habitDue', () => {
  it('follows the days of the week, empty meaning every day', () => {
    const mwf = habit({ days: [1, 3, 5] })
    expect(habitDue(mwf, '2026-12-07')).toBe(true)
    expect(habitDue(mwf, '2026-12-08')).toBe(false)
    expect(['2026-12-06', '2026-12-08', '2026-12-12'].every((d) => habitDue(habit(), d))).toBe(true)
  })
  it('stays inside the start and goal end, and never shows an archived habit', () => {
    const h = habit({ start: '2026-12-10', end: '2026-12-11' })
    expect(['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map((d) => habitDue(h, d))).toEqual(
      [false, true, true, false],
    )
    expect(habitDue(habit({ archived: true }), today)).toBe(false)
  })
  it('repeats every N days from the start', () => {
    const h = habit({ start: '2026-12-01', interval: 3 })
    expect(
      ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-07'].map((d) => habitDue(h, d)),
    ).toEqual([true, false, true, false, true])
  })
  it('keeps a weekly target due until enough days of the week are done', () => {
    const h = habit({ weekly: 2, logs: { '2026-12-07': 1, '2026-12-08': 1 } })
    expect(habitDue(h, '2026-12-07')).toBe(true)
    expect(habitDue(h, '2026-12-09')).toBe(false)
    expect(habitDue(h, '2026-12-13')).toBe(true)
    expect(habitDue(h, '2026-12-06', 1)).toBe(true)
  })
})

describe('habit logic', () => {
  it('habitDetail opens the habit on the Habit tab', () => {
    expect(habitDetail(water)).toEqual({ tab: 'habits', panel: 'habits/full/detail/water', fields: {} })
  })
  it('counts streaks over scheduled days, letting today stay open', () => {
    expect(
      streaks(habit({ logs: { '2026-12-09': 1, '2026-12-10': 1, '2026-12-11': 1 } }), today),
    ).toEqual({ current: 3, best: 3, unit: 'Days' })
    expect(
      streaks(
        habit({
          logs: { '2026-12-01': 1, '2026-12-02': 1, '2026-12-03': 1, '2026-12-11': 1, '2026-12-12': 1 },
        }),
        today,
      ),
    ).toEqual({ current: 2, best: 3, unit: 'Days' })
    expect(
      streaks(
        habit({ days: [1, 3, 5], logs: { '2026-12-07': 1, '2026-12-09': 1, '2026-12-11': 1 } }),
        today,
      ).current,
    ).toBe(3)
    expect(
      streaks(habit({ weekly: 2, logs: { '2026-11-30': 1, '2026-12-01': 1, '2026-12-07': 1 } }), today),
    ).toEqual({ current: 1, best: 1, unit: 'Weeks' })
    expect(streaks(water, today).current).toBe(0)
  })
  it('rates a month over its scheduled days up to today', () => {
    const h = habit({
      start: '2026-12-01',
      logs: {
        '2026-12-01': 1,
        '2026-12-02': 1,
        '2026-12-03': 1,
        '2026-12-04': 1,
        '2026-12-05': 1,
        '2026-12-06': 1,
        '2026-12-20': 1,
      },
    })
    expect(monthStats(h, '2026-12', today)).toEqual({ done: 6, due: 12, rate: 50 })
  })
  it('reads and shows reminder times', () => {
    expect(['8:30', '0830', ' 21:05 ', '24:00', '7:5', 'ab'].map(parseTime)).toEqual([
      '08:30',
      '08:30',
      '21:05',
      null,
      null,
      null,
    ])
    expect(['08:30', '00:05', '13:00'].map((t) => formatTime(t, false))).toEqual([
      '8:30 AM',
      '12:05 AM',
      '1:00 PM',
    ])
    expect(formatTime('13:00', true)).toBe('13:00')
  })
  it('labels frequencies', () => {
    expect([[], [1, 2, 3, 4, 5], [0, 6], [1, 3, 5]].map((days) => frequencyLabel({ days }))).toEqual([
      'Daily',
      'Weekdays',
      'Weekends',
      'Mon, Wed, Fri',
    ])
    expect(frequencyLabel({ days: [], weekly: 1 })).toBe('1 day per week')
    expect(frequencyLabel({ days: [], interval: 3 })).toBe('Every 3 days')
  })
  it('builds a habit from the editor, or says what is wrong', () => {
    const form = (over: Record<string, string>) => ({
      ...habitForm({ name: 'Run', icon: '🏃', color: '#ffb38a' }, today, ''),
      ...over,
    })
    expect(habitFromForm(form({ name: ' ' }), undefined, 'n', today)).toBe('Give the habit a name.')
    expect(habitFromForm(form({ goal: '0' }), undefined, 'n', today)).toBe(
      'Set a goal between 1 and 9999.',
    )
    expect(habitFromForm(form({ days: '' }), undefined, 'n', today)).toBe(
      'Pick at least one day of the week.',
    )
    expect(habitFromForm(form({ freq: 'weekly', weekly: '7' }), undefined, 'n', today)).toBe(
      'Pick 1 to 6 days per week.',
    )
    expect(habitFromForm(form({ freq: 'interval', interval: '1' }), undefined, 'n', today)).toBe(
      'Repeat every 2 to 365 days.',
    )
    expect(habitFromForm(form({ reminder: '25:00' }), undefined, 'n', today)).toBe(
      'Enter the reminder as HH:mm, like 08:30.',
    )
    expect(
      habitFromForm(
        form({ target: '30', reminder: '7:15', freq: 'weekly', weekly: '3' }),
        undefined,
        'n',
        today,
      ),
    ).toEqual({
      id: 'n',
      name: 'Run',
      icon: '🏃',
      color: '#ffb38a',
      goal: 1,
      unit: 'Count',
      section: 'Others',
      start: today,
      days: [0, 1, 2, 3, 4, 5, 6],
      logs: {},
      end: '2027-01-10',
      weekly: 3,
      reminder: '07:15',
    })
    const edited = habitFromForm(
      { ...habitForm(water, today, ''), name: 'Water' },
      water,
      water.id,
      today,
    ) as Habit
    expect(edited).toMatchObject({ id: 'water', name: 'Water', goal: 3, unit: 'Cup', logs: water.logs })
    expect(newHabitId([habit({ id: 'habit-5' }), habit({ id: 'habit-5-2' })], 5)).toBe('habit-5-3')
  })
  it('reads panels into routes', () => {
    expect(habitRoute('')).toEqual({ page: 'main', home: '', id: '', sheet: '', log: null })
    expect(habitRoute('habits/menu').sheet).toBe('menu')
    expect(habitRoute('habits/log/water/2026-12-12')).toEqual({
      page: 'main',
      home: '',
      id: '',
      sheet: '',
      log: { id: 'water', date: today },
    })
    expect(habitRoute('habits/full/detail/water/more')).toEqual({
      page: 'detail',
      home: 'habits/full/detail/water',
      id: 'water',
      sheet: 'more',
      log: null,
    })
    expect(habitRoute('habits/full/edit/goal')).toMatchObject({
      page: 'edit',
      home: 'habits/full/edit',
      sheet: 'goal',
    })
  })
})

describe('Habit tab', () => {
  it('shows the week and today’s habits by section, as in the reference', () => {
    const m = model({}, [water, rise])
    const shown = text(m)
    for (const s of [
      'Habit',
      'Sun',
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Morning',
      'Others',
      'Early to rise',
      'Drink water',
      '1 / 3 Cup',
      'Total Days',
    ])
      expect(shown).toContain(s)
    expect(shown.indexOf('Morning')).toBeLessThan(shown.indexOf('Others'))
    expect(weekOf(today, 0)).toEqual([
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ])
    expect(text(model())).toContain('Build a good habit')
  })
  it('checks in, up to the goal, and refuses a day still to come', () => {
    let m = model({}, [water])
    m = tap(m, 'Check in Drink water')
    m = tap(m, 'Check in Drink water')
    expect(saved(m, 'water').logs[today]).toBe(3)
    expect(text(m)).toContain('3 / 3 Cup')
    m = tap(m, 'Undo Drink water')
    expect(saved(m, 'water').logs[today]).toBeUndefined()
    const future = model({ date: '2026-12-14' }, [water])
    expect(patchOf(future, 'Check in Drink water').error).toMatch(/hasn't come/)
  })
  it('moves through days and weeks, and folds sections', () => {
    let m = model({}, [water, rise])
    m = tap(m, 'Select Thursday, December 10')
    expect(m.date).toBe('2026-12-10')
    const strip = elements(m).find((n) => n.handlers.swipeLeft)!
    expect(applyPatch(m, (strip.handlers.swipeLeft as { patch: Patch }).patch).date).toBe('2026-12-17')
    expect(applyPatch(m, (strip.handlers.swipeRight as { patch: Patch }).patch).date).toBe('2026-12-03')
    m = tap(m, 'Collapse Morning')
    expect(text(m)).not.toContain('Early to rise')
    m = tap(m, 'Expand Morning')
    expect(text(m)).toContain('Early to rise')
  })
  it('hides only the days a habit is not due', () => {
    const mwf = habit({ id: 'mwf', name: 'Gym', days: [1, 3, 5] })
    expect(text(model({ date: '2026-12-07' }, [mwf]))).toContain('Gym')
    expect(text(model({ date: '2026-12-08' }, [mwf]))).toContain('No habits on this day')
  })
  it('adds a habit from the gallery', () => {
    let m = tap(model(), 'Add habit')
    expect(m.panel).toBe('habits/full/gallery')
    expect(text(m)).toContain('Gallery')
    for (const t of templates.Suggested) expect(text(m)).toContain(t.quote)
    m = tap(m, 'Add Drink water')
    expect(m.panel).toBe('habits/full/edit')
    expect(m.fields).toMatchObject({
      name: 'Drink water',
      goal: '3',
      unit: 'Cup',
      back: 'habits/full/gallery',
    })
    for (const shown of ['New Habit', 'Name', 'Icon', 'Quote']) expect(text(m)).toContain(shown)
    expect(m.fields.quote).toBe('Stay moisturized')
    m = tap(m, 'Next')
    for (const shown of [
      'Frequency',
      'DAILY',
      '3 Cup daily',
      'Dec 12',
      'Forever',
      'Section',
      'Reminder',
    ])
      expect(text(m)).toContain(shown)
    m = tap(m, 'Save habit')
    expect(m).toMatchObject({ panel: '', date: today, fields: {} })
    expect(m.data.habits).toMatchObject([
      {
        name: 'Drink water',
        goal: 3,
        unit: 'Cup',
        start: today,
        days: [0, 1, 2, 3, 4, 5, 6],
        logs: {},
      },
    ])
    expect(text(m)).toContain('0 / 3 Cup')
    m = tap(tap(m, 'Add habit'), 'Sports')
    expect(text(m)).toContain('Run for a better life')
    m = tap(m, 'Run')
    expect(m.fields).toMatchObject({ name: 'Run', freq: 'weekly', weekly: '3' })
    expect(tap(m, 'Back').panel).toBe('habits/full/gallery')
  })
  it('creates a custom habit in two steps: name, icon and quote, then the schedule', () => {
    let m = tap(tap(model(), 'Habit options'), 'Create a new habit')
    expect(text(m)).toContain('New Habit')
    expect(patchOf(m, 'Next').error).toBe('Give the habit a name.')
    m = type(m, 'Habit name', 'Stretch')
    m = tap(m, 'Icon 🧘')
    expect(m.fields).toMatchObject({ icon: '🧘', color: '#97e38b' })
    m = tap(m, 'Use letter icon')
    expect(m.fields).toMatchObject({ icon: 'S', color: letterColor })
    m = tap(m, 'New quote')
    expect(m.fields.quote).toBe(quotes[0])
    m = tap(m, 'Next')
    expect(m.fields.step).toBe('schedule')
    m = tap(m, 'Skip Sunday')
    expect(m.fields.days).toBe('1,2,3,4,5,6')
    m = tap(tap(m, 'Weekly'), 'Increase weekly')
    expect(m.fields).toMatchObject({ freq: 'weekly', weekly: '4' })
    expect(text(m)).toContain('4 days per week')
    m = tap(tap(m, 'Goal'), 'Reach a certain amount')
    m = tap(type(type(m, 'Amount', '15'), 'Unit', 'Minutes'), 'Done')
    expect(text(m)).toContain('15 Minutes daily')
    m = tap(m, 'Section Night')
    m = tap(m, 'Add reminder')
    m = type(m, 'HH:mm', '7:5')
    expect(patchOf(m, 'Set reminder').error).toMatch(/HH:mm/)
    m = tap(type(m, 'HH:mm', '0745'), 'Set reminder')
    expect(m).toMatchObject({ panel: 'habits/full/edit', fields: { reminder: '07:45' } })
    expect(text(m)).toContain('7:45 AM')
    m = tap(tap(m, 'Start date'), 'Start on December 14, 2026')
    m = tap(tap(m, 'Goal days'), '21 days')
    expect(text(m)).toContain('Dec 14')
    expect(text(m)).toContain('21 days')
    expect(tap(m, 'Back').fields).toMatchObject({ step: '', name: 'Stretch', reminder: '07:45' })
    const save = patchOf(m, 'Save habit')
    expect(save.action).toBe('notify')
    m = applyPatch(m, save)
    expect(m).toMatchObject({ panel: '', date: '2026-12-14' })
    expect(m.data.habits[0]).toMatchObject({
      name: 'Stretch',
      icon: 'S',
      weekly: 4,
      goal: 15,
      unit: 'Minutes',
      section: 'Night',
      reminder: '07:45',
      start: '2026-12-14',
      end: '2027-01-03',
    })
    expect(text(m)).toContain('0 / 15 Minutes')
    const letter = elements(m).find((n) => n.tag === 'text' && View.textOf(n) === 'S')!
    expect((letter.props.style as { color: string }).color).toBe('white')
  })
  it('starts a blank habit as Daily Check-in style: smile icon, ticked in the grid, and a ready quote', () => {
    const fromMenu = tap(tap(model(), 'Habit options'), 'Create a new habit')
    const fromGallery = tap(tap(model(), 'Add habit'), 'Create a new habit')
    for (const m of [fromMenu, fromGallery]) {
      expect(m.fields).toMatchObject({ name: '', icon: '🙂', color: '#97e38b', quote: 'Go for it.' })
      const name = elements(m).find((n) => n.attrs.id === 'Habit name')!
      expect(name.props).toMatchObject({ placeholder: 'Daily Check-in', value: '' })
      expect(elements(m).find((n) => n.attrs.id === 'Quote')!.props.value).toBe('Go for it.')
      expect(artOf(m)[0]).toBe('smile')
      expect(tickedIcons(m)).toEqual(['Icon 🙂'])
      expect(patchOf(m, 'Next').error).toBe('Give the habit a name.')
    }
    let m = tap(fromMenu, 'Icon 🥛')
    expect(m.fields).toMatchObject({ icon: '🥛', color: '#80f3cd', quote: 'Go for it.' })
    m = tap(type(m, 'Habit name', 'Water'), 'Use letter icon')
    expect(m.fields).toMatchObject({ icon: 'W', color: '#34bac5' })
    expect(letterColor).toBe('#34bac5')
    m = tap(tap(m, 'Next'), 'Save habit')
    expect(m.data.habits[0]).toMatchObject({ name: 'Water', icon: 'W', quote: 'Go for it.' })
  })
  it('adds a section of its own and groups habits under it before Others', () => {
    const form = {
      ...habitForm({ name: 'Plan the week', icon: '📋', color: '#7bc4fa' }, today, ''),
      step: 'schedule',
    }
    let m = tap(
      applyPatch(model({}, [rise]), { panel: 'habits/full/edit', fields: form }),
      'New section',
    )
    expect(patchOf(m, 'Add section').error).toBe('Give the section a name.')
    m = tap(type(m, 'Section name', 'Work'), 'Add section')
    expect(m.data.prefs.habitSections).toEqual(['Work'])
    expect(m.fields.section).toBe('Work')
    m = tap(type(tap(m, 'New section'), 'Section name', 'night'), 'Add section')
    expect(m.fields.section).toBe('Night')
    expect(m.data.prefs.habitSections).toEqual(['Work'])
    m = tap(tap(m, 'Section Work'), 'Save habit')
    m = applyPatch(m, { data: { ...m.data, habits: [...m.data.habits, water] } })
    const shown = text(m)
    expect(shown.indexOf('Morning')).toBeLessThan(shown.indexOf('Work'))
    expect(shown.indexOf('Work')).toBeLessThan(shown.indexOf('Plan the week'))
    expect(shown.indexOf('Plan the week')).toBeLessThan(shown.indexOf('Others'))
  })
  it('logs an amount and a note, and lists notes in the habit log', () => {
    let m = model({}, [water])
    m = tap(m, 'Open Drink water', 'longPress')
    expect(m.panel).toBe('habits/log/water/2026-12-12')
    m = tap(m, 'Log one more')
    m = type(m, 'How did it go?', 'Two big glasses before lunch')
    m = tap(m, 'Save log')
    expect(m.panel).toBe('')
    expect(saved(m, 'water')).toMatchObject({
      logs: { [today]: 2 },
      notes: { [today]: 'Two big glasses before lunch' },
    })
    m = tap(m, 'Habit log')
    expect(text(m)).toContain('Two big glasses before lunch')
    m = tap(m, 'Log of Drink water on 2026-12-12')
    expect(m.panel).toBe('habits/full/records/log/water/2026-12-12')
    m = tap(type(m, 'How did it go?', ''), 'Save log')
    expect(m.panel).toBe('habits/full/records')
    expect(text(m)).toContain('No habit logs yet')
  })
  it('shows a habit’s statistics, and edits its days from the calendar', () => {
    let m = tap(applyPatch(model({}, [rise]), habitDetail(rise)), 'Open history')
    const shown = text(m)
    for (const s of [
      'Monthly check-ins',
      'Total check-ins',
      'Monthly check-in rate',
      'Current streak',
      'December 2026',
      'Habit Log',
    ])
      expect(shown).toContain(s)
    m = tap(m, 'Check in December 12')
    expect(saved(m, 'rise').logs[today]).toBe(1)
    m = tap(m, 'Undo December 10')
    expect(saved(m, 'rise').logs['2026-12-10']).toBeUndefined()
    expect(has(m, 'Check in December 13')).toBe(false)
    m = tap(m, 'Check in December 9', 'longPress')
    expect(m.panel).toBe('habits/full/detail/rise/log/rise/2026-12-09')
    m = tap(type(m, 'How did it go?', 'Up at six'), 'Save log')
    expect(m.panel).toBe('habits/full/detail/rise')
    expect(text(m)).toContain('Up at six')
    m = tap(m, 'Previous month')
    expect(text(m)).toContain('November 2026')
    expect(tap(m, 'Back').panel).toBe('')
  })
  it.each(['Save log', 'Cancel log'])('releases pending reminders after %s', (action) => {
    const fields = { back: 'habits/full/stats', month: '2026-12', view: 'history' }
    let m = model({ ...habitDetail(rise), fields }, [rise])
    const due = { ...blankTask(t0, 'inbox', today), time: '10:00', reminder: 0 }
    m = applyPatch(m, { save: { tasks: [due] } })
    const log = tap(m, 'Check in December 9', 'longPress')
    expect(tap(log, action).fields).toEqual(fields)
    const waiting = applyPatch(log, {
      reminder: { id: due.id, when: t0, action: 'open', received: t0 + 1 },
    })
    expect(waiting.editor).toBeNull()
    expect(tap(waiting, action).editor?.id).toBe(due.id)
  })
  it('edits a habit and keeps its history', () => {
    let m = tap(applyPatch(model({}, [rise]), habitDetail(rise)), 'Open history')
    m = tap(m, 'Edit habit')
    expect(text(m)).toContain('Edit Habit')
    m = tap(type(m, 'Habit name', 'Rise at six'), 'Save habit')
    expect(m.panel).toBe('habits/full/detail/rise')
    expect(saved(m, 'rise')).toMatchObject({ name: 'Rise at six', logs: rise.logs })
  })
  it('ticks a saved habit’s icon in the editor and keeps its own colour', () => {
    const milk = habit({ id: 'milk', icon: '🥛', color: '#ffb38a' })
    let m = tap(tap(applyPatch(model({}, [milk]), habitDetail(milk)), 'Open history'), 'Edit habit')
    expect(tickedIcons(m)).toEqual(['Icon 🥛'])
    m = tap(type(m, 'Habit name', 'Milk'), 'Save habit')
    expect(saved(m, 'milk')).toMatchObject({ icon: '🥛', color: '#ffb38a' })
  })
  it('archives, restores and deletes, asking twice before deleting', () => {
    let m = applyPatch(model({}, [water, rise]), habitDetail(water))
    m = tap(tap(m, 'Habit actions'), 'Archive habit')
    expect(m.panel).toBe('')
    expect(saved(m, 'water').archived).toBe(true)
    expect(text(m)).not.toContain('Drink water')
    m = tap(tap(m, 'Habit options'), 'Archived habits')
    expect(text(m)).toContain('Drink water')
    m = tap(m, 'Restore Drink water')
    expect(saved(m, 'water').archived).toBeUndefined()
    m = tap(tap(m, 'Active'), 'Archive Drink water')
    m = tap(m, 'Archived')
    m = tap(m, 'Delete Drink water')
    expect(m.data.habits).toHaveLength(2)
    m = tap(m, 'Confirm delete Drink water')
    expect(m.data.habits.map((h) => h.id)).toEqual(['rise'])
    m = tap(applyPatch(m, habitDetail(rise)), 'Habit actions')
    m = tap(m, 'Delete habit')
    expect(text(m)).toContain('Tap again to delete for good')
    m = tap(m, 'Tap again to delete for good')
    expect(m).toMatchObject({ panel: '' })
    expect(m.data.habits).toEqual([])
  })
  it('hides completed habits from the menu', () => {
    const done = { ...water, logs: { [today]: 3 } }
    let m = tap(tap(model({}, [done, rise]), 'Habit options'), 'Hide completed habits')
    expect(m.data.prefs.habitHideDone).toBe(true)
    expect(text(m)).not.toContain('Drink water')
    m = tap(tap(m, 'Habit options'), 'Show completed habits')
    expect(text(m)).toContain('Drink water')
  })
  it('sums up the week in statistics', () => {
    let m = tap(model({}, [water, rise]), 'Habit statistics')
    expect(text(m)).toContain('Dec 6 – Dec 12, 2026')
    expect(text(m)).toContain('Perfect days')
    m = tap(m, 'Previous week')
    expect(text(m)).toContain('Nov 29 – Dec 5, 2026')
    m = tap(m, 'Statistics of Drink water')
    expect(m.panel).toBe('habits/full/detail/water')
    expect(tap(m, 'Back').panel).toBe('habits/full/stats')
  })
})

describe('habit art', () => {
  it('draws every gallery and editor icon as Checkkit art while saving the same emoji', () => {
    const saved = [
      ...habitIcons.flat().map(([icon]) => icon),
      ...categories.flatMap((cat) => templates[cat].map((t) => t.icon)),
      '🎯',
    ]
    expect(saved.filter((icon) => habitArtFor(icon) === undefined)).toEqual([])
    expect(artOf(tap(model(), 'Add habit')).slice(0, 7)).toEqual([
      'smile',
      'water',
      'breakfast',
      'banana',
      'sun',
      'sleep',
      'words',
    ])
    const m = tap(tap(model(), 'Add habit'), 'Drink water')
    expect(artOf(m)).toContain('water')
    expect(tap(m, 'Icon 😴').fields).toMatchObject({ icon: '😴', color: '#6e81ed' })
  })
  it('matches saved emoji with or without a variation selector', () => {
    expect(habitArtFor('☀️')).toBe('sun')
    expect(habitArtFor('☀')).toBe('sun')
    expect(habitArtFor('🛏️')).toBe('bed')
  })
  it('keeps drawing letters and unknown or custom emoji as text', () => {
    for (const icon of ['S', '🦄', 'constructor', '']) expect(habitArtFor(icon)).toBeUndefined()
    const m = model({}, [
      habit({ id: 'odd', name: 'Ride', icon: '🦄' }),
      habit({ id: 'l', icon: 'S', color: letterColor }),
    ])
    expect(artOf(m)).toEqual([])
    expect(text(m)).toContain('🦄')
    const letter = elements(m).find((n) => n.tag === 'text' && View.textOf(n) === 'S')!
    expect((letter.props.style as { color: string }).color).toBe('white')
  })
  it('draws each piece of art from finite shapes on its 32 grid', () => {
    for (const [name, shapes] of Object.entries(habitArt)) {
      expect(shapes.length, name).toBeGreaterThan(0)
      for (const [, props] of shapes)
        for (const [key, v] of Object.entries(props)) {
          if (typeof v === 'number')
            expect(Number.isFinite(v) && v >= 0 && v <= 32, `${name}.${key}`).toBe(true)
          // Path points, including the computed moon and sun cut-outs, stay on the grid too.
          if (key === 'd')
            for (const n of String(v).match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? [])
              expect(Number(n) >= 0 && Number(n) <= 32, `${name}.d ${n}`).toBe(true)
        }
    }
  })
  it('keeps the reference grid colours on the editor icons', () => {
    expect(habitIcons.map((row) => row.slice(0, 8).map(([, col]) => col))).toEqual([
      ['#97e38b', '#80f3cd', '#ff9bac', '#7bc4fa', '#97e38b', '#fee068', '#f18bec', '#f18bec'],
      ['#6e81ed', '#97e38b', '#fdb368', '#f18bec', '#fdb368', '#97e38b', '#7bc4fa', '#6e81ed'],
      ['#a0efed', '#fee068', '#ff8585', '#fee068', '#7bc4fa', '#ff9bac', '#ff8585', '#7bc4fa'],
      ['#ff8585', '#a0efed', '#a0efed', '#d7eb63', '#7bc4fa', '#a0efed', '#ff8585', '#a0efed'],
      ['#f18bec', '#ff8585', '#6e81ed', '#ff9bac', '#97e38b', '#d7eb63', '#f18bec', '#f18bec'],
    ])
  })
})

describe('saved habits', () => {
  it('come back from storage with their sections, settings, notes and schedules', () => {
    const full = habit({
      id: 'full',
      section: 'Work',
      icon: 'S',
      color: letterColor,
      quote: 'Keep going',
      weekly: 3,
      end: '2027-01-03',
      reminder: '07:45',
      archived: true,
      logs: { [today]: 1 },
      notes: { [today]: 'Felt good' },
    })
    const m = model({}, [full, habit({ id: 'every', interval: 3 })])
    const data = { ...m.data, prefs: { ...m.data.prefs, habitSections: ['Work'], habitHideDone: true } }
    const back = decodeNotebook(JSON.stringify(data))
    expect(back.habits).toEqual(data.habits)
    expect(back.prefs).toMatchObject({ habitSections: ['Work'], habitHideDone: true })
  })
})

describe('every habit screen and sheet', () => {
  const list = [
    water,
    rise,
    habit({ id: 'arch', name: 'Old', archived: true, notes: { '2026-12-01': 'Gone' } }),
  ]
  const editing = habitForm(water, today, '')
  const creating = habitForm(
    { name: 'Run', icon: '🏃', color: '#ffb38a', reminder: '09:00' },
    today,
    '',
  )
  const light = model({}, list)
  const states: [string, Model][] = [
    ['empty', model()],
    ['main', model({}, list)],
    ['light', { ...light, data: { ...light.data, prefs: { ...light.data.prefs, theme: 'light' } } }],
    ['menu', model({ panel: 'habits/menu' }, list)],
    ['log', model({ panel: 'habits/log/water/2026-12-12' }, list)],
    ['log yes/no', model({ panel: 'habits/log/rise/2026-12-12' }, list)],
    ...categories.map(
      (category) =>
        [
          'gallery ' + category,
          model({ panel: 'habits/full/gallery', fields: { category } }, list),
        ] as [string, Model],
    ),
    ...['', '/goal', '/start', '/target', '/section', '/reminder'].map(
      (s) =>
        ['edit' + s, model({ panel: 'habits/full/edit' + s, fields: editing }, list)] as [
          string,
          Model,
        ],
    ),
    ['new name', model({ panel: 'habits/full/edit', fields: creating }, list)],
    [
      'new schedule',
      model({ panel: 'habits/full/edit', fields: { ...creating, step: 'schedule' } }, list),
    ],
    ...(['weekly', 'interval'] as const).map(
      (freq) =>
        [
          'new ' + freq,
          model({ panel: 'habits/full/edit', fields: { ...creating, step: 'schedule', freq } }, list),
        ] as [string, Model],
    ),
    ['detail', model({ panel: 'habits/full/detail/water' }, list)],
    ['detail more', model({ panel: 'habits/full/detail/arch/more' }, list)],
    ['detail log', model({ panel: 'habits/full/detail/water/log/water/2026-12-12' }, list)],
    ['detail missing', model({ panel: 'habits/full/detail/nope' }, list)],
    ['stats', model({ panel: 'habits/full/stats' }, list)],
    ['stats empty', model({ panel: 'habits/full/stats' })],
    ['records', model({ panel: 'habits/full/records' }, list)],
    ['manage', model({ panel: 'habits/full/manage' }, list)],
    ['manage archived', model({ panel: 'habits/full/manage', fields: { view: 'archived' } }, list)],
  ]
  // The native host draws only the icons glyphs.ts exports; read it as text, since importing it loads React Native.
  const glyphs = new Set(
    [...readFileSync(new URL('./glyphs.ts', import.meta.url), 'utf8').matchAll(/as (\w+)\s*\}/g)].map(
      (m) => m[1],
    ),
  )
  it.each(states)(
    '%s gives siblings distinct keys, draws only icons the host has and uses known tags',
    (_, m) => {
      const root = render(m)
      expect((root as View.Element<Msg>).props.style).toMatchObject({ flex: 1 })
      for (const node of elements(m)) {
        const keys = node.children
          .filter((c): c is View.Element<Msg> => c._tag === 'Element' && c.elementKey !== undefined)
          .map((c) => c.tag + '[' + c.elementKey + ']')
        expect(new Set(keys).size).toBe(keys.length)
        expect(tags).toContain(node.tag)
        if (node.tag === 'icon')
          expect(glyphs.has(String(node.props.name)), String(node.props.name)).toBe(true)
      }
    },
  )
  it('keeps full-screen pages under habits/full/ so the shell hides the tab bar', () => {
    const m = model({}, list)
    for (const id of ['Add habit', 'Habit statistics', 'Habit log', 'Open Drink water'])
      expect(patchOf(m, id).panel).toMatch(/^habits\/full\//)
    expect(patchOf(m, 'Habit options').panel).toBe('habits/menu')
  })
})

it('keeps multiple reminders and allows one time to be removed independently', () => {
  let m = tap(tap(tap(model(), 'Add habit'), 'Drink water'), 'Next')
  for (const t of ['09:00', '12:00', '18:00', '12:00']) m = tap(m, 'Reminder ' + t)
  const h = tap(m, 'Save habit').data.habits[0]
  expect(h.reminders).toEqual(['09:00', '18:00'])
  expect(habitForm(h, today, '').additionalTimes).toBe('18:00')
})
it('saves reminder and logging switches and lets a check-in be confirmed with a note', () => {
  let m = tap(tap(applyPatch(model({}, [water]), habitDetail(water)), 'Open history'), 'Edit habit')
  m = tap(tap(m, 'Constant Reminder'), 'Show habit log on check-in')
  const h = tap(m, 'Save habit').data.habits[0]
  expect(h).toMatchObject({ constant: true, reminder: '09:00', logPrompt: true })
  m = tap(model({}, [h]), 'Check in Drink water')
  expect(m.fields.amount).toBe('2')
  expect(m.data.habits[0].logs[today]).toBe(1)
  m = tap(type(m, 'How did it go?', 'A second glass'), 'Save log')
  expect(m.data.habits[0].logs[today]).toBe(2)
  expect(m.data.habits[0].notes?.[today]).toBe('A second glass')
})
