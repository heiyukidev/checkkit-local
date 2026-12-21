import { describe, it, expect } from 'vitest'
import { View } from 'effect/ui'
import { advanceTimer, focus, focusSeconds, recordFromFields, timerEndsAt } from './focus'
import { fresh, initial } from './initial'
import { blankTask, type Model, type Patch, type Timer } from './model'
import { ui } from './ui'

const t0 = new Date(2026, 11, 12, 10, 0).getTime()
const sec = 1000

function start(): Model {
  const m = initial({ ...fresh(t0), onboarded: true }, t0)
  return { ...m, tab: 'focus' }
}
// Mirrors the shell's contract: fieldsPatch merges into fields, save shallow-merges Data, the rest shallow-merges Model.
function apply(m: Model, p: Patch): Model {
  const { save, fieldsPatch, action: _action, ...rest } = p
  const next = { ...m, ...rest, data: save ? { ...m.data, ...save } : m.data }
  return fieldsPatch ? { ...next, fields: { ...next.fields, ...fieldsPatch } } : next
}
// makeHelper is runtime-exported but marked internal, so its declaration is stripped from the types.
const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const render = (m: Model) => focus(ui(makeHelper({}, undefined), m))
const elements = (m: Model) =>
  [...View.nodes(render(m))].filter((n): n is View.Element<any> => n._tag === 'Element')
const find = (m: Model, id: string) => elements(m).find((n) => n.attrs.id === id)
function tap(m: Model, id: string): Model {
  const node = find(m, id)
  if (!node)
    throw new Error(
      `No "${id}" on screen; have: ${elements(m)
        .map((n) => n.attrs.id)
        .filter(Boolean)
        .join(', ')}`,
    )
  return apply(m, (node.handlers.press as { patch: Patch }).patch)
}
function type(m: Model, id: string, value: string): Model {
  const handler = find(m, id)?.handlers.change as (v: string) => { patch: Patch }
  return apply(m, handler(value).patch)
}
const at = (m: Model, now: number): Model => {
  const timer = advanceTimer(m.data.timer, now)
  return { ...m, now, data: timer === m.data.timer ? m.data : { ...m.data, timer } }
}
const digits = (m: Model) => View.textOf(find(m, 'Timer digits')!)

describe('advanceTimer', () => {
  const running: Timer = {
    mode: 'pomo',
    duration: 1500,
    elapsed: 100,
    started: t0,
    label: 'Write',
    history: [],
    breakMinutes: 10,
  }
  it('returns the same timer until the session ends, and for paused timers and stopwatches', () => {
    expect(advanceTimer(running, t0 + 1399 * sec)).toBe(running)
    const paused = { ...running, started: null }
    expect(advanceTimer(paused, t0 + 9e9)).toBe(paused)
    const stopwatch = { ...running, mode: 'stopwatch' as const }
    expect(advanceTimer(stopwatch, t0 + 9e9)).toBe(stopwatch)
  })
  it('records a finished focus session at its real end, even when the tick comes late, then waits on the break', () => {
    const end = t0 + 1400 * sec
    expect(timerEndsAt(running)).toBe(end)
    const next = advanceTimer(running, end + 600 * sec)
    expect(next.history).toEqual([{ start: end - 1500 * sec, seconds: 1500, label: 'Write' }])
    expect(next).toMatchObject({ rest: true, duration: 600, started: null, elapsed: 0 })
  })
  it('ends a break back in focus without recording it', () => {
    const brk: Timer = { ...running, rest: true, duration: 300, elapsed: 0 }
    const next = advanceTimer(brk, t0 + 300 * sec)
    expect(next).toMatchObject({ rest: false, started: null, elapsed: 0, history: [] })
  })
})

describe('Focus screen', () => {
  it('runs a pomo through pause, resume, completion, break and back', () => {
    let m = start()
    expect(digits(m)).toBe('25:00')
    m = tap(m, 'Start')
    expect(m.data.timer).toMatchObject({ started: t0, elapsed: 0, duration: 1500 })
    m = at(m, t0 + 61 * sec)
    expect(digits(m)).toBe('23:59')
    m = tap(m, 'Pause')
    expect(m.data.timer).toMatchObject({ started: null, elapsed: 61 })
    m = at(m, t0 + 500 * sec)
    expect(digits(m)).toBe('23:59')
    m = tap(m, 'Continue')
    expect(m.data.timer.started).toBe(t0 + 500 * sec)
    m = at(m, t0 + 1938 * sec)
    expect(digits(m)).toBe('00:01')
    m = at(m, t0 + 1939 * sec)
    expect(m.data.timer.history).toHaveLength(1)
    expect(m.data.timer).toMatchObject({ rest: true, duration: 300 })
    expect(View.textOf(render(m))).toContain('Break')
    expect(digits(m)).toBe('05:00')
    m = tap(m, 'Start break')
    m = at(m, m.now + 300 * sec)
    expect(m.data.timer).toMatchObject({ rest: false, started: null })
    expect(digits(m)).toBe('25:00')
  })
  it('ends a pomo early, keeping sessions of a minute or more', () => {
    let m = tap(start(), 'Start')
    m = at(m, t0 + 30 * sec)
    m = tap(tap(m, 'Pause'), 'End')
    expect(m.data.timer).toMatchObject({ started: null, elapsed: 0, history: [] })
    m = tap(m, 'Start')
    m = at(m, m.now + 125 * sec)
    m = tap(tap(m, 'Pause'), 'End')
    expect(m.data.timer.history).toEqual([{ start: t0 + 30 * sec, seconds: 125, label: 'Focus' }])
  })
  it('switches to the stopwatch only while idle, and records what it counted', () => {
    let m = tap(start(), 'Stopwatch')
    expect(m.data.timer.mode).toBe('stopwatch')
    expect(digits(m)).toBe('00:00')
    m = tap(m, 'Start')
    m = at(m, t0 + 3725 * sec)
    expect(digits(m)).toBe('1:02:05')
    expect(tap(m, 'Pomo').data.timer.mode).toBe('stopwatch')
    m = tap(tap(m, 'Pause'), 'End')
    expect(m.data.timer.history).toEqual([{ start: t0, seconds: 3725, label: 'Focus' }])
    expect(tap(m, 'Pomo').data.timer.mode).toBe('pomo')
  })
  it('sets custom focus and break lengths that outlast a break', () => {
    let m = tap(tap(start(), 'Focus menu'), 'Focus and break duration')
    expect(m.panel).toBe('focus/duration')
    m = tap(m, 'Focus 45 minutes')
    m = type(m, 'Break minutes (1–60)', '12')
    m = tap(m, 'Save duration')
    expect(m.panel).toBe('')
    expect(digits(m)).toBe('45:00')
    m = tap(m, 'Start')
    m = at(m, t0 + 45 * 60 * sec)
    expect(digits(m)).toBe('12:00')
    m = tap(m, 'Skip break')
    expect(digits(m)).toBe('45:00')
    expect(m.data.timer.duration).toBe(2700)
    expect(focusSeconds(m.data)).toBe(2700)
  })
  it('refuses a duration out of range', () => {
    let m = tap(tap(start(), 'Focus menu'), 'Focus and break duration')
    m = type(m, 'Focus minutes (1–180)', '0')
    expect(tap(m, 'Save duration').panel).toBe('focus/duration')
  })
  it('links an open task to the timer on a full-screen picker', () => {
    let m = start()
    m = {
      ...m,
      data: {
        ...m.data,
        tasks: [
          { ...blankTask(1, 'work'), id: 'a', title: 'Draft report' },
          { ...blankTask(2, 'work'), id: 'b', title: 'Done thing', completed: 5 },
        ],
      },
    }
    m = tap(m, 'Link a task')
    expect(m.panel).toBe('focus/full/link')
    expect(find(m, 'Focus on Done thing')).toBeUndefined()
    m = type(m, 'Search tasks', 'draft')
    m = tap(m, 'Focus on Draft report')
    expect(m.panel).toBe('')
    expect(m.data.timer.label).toBe('Draft report')
    expect(View.textOf(render(m))).toContain('Draft report')
    m = tap(tap(m, 'Focus menu'), 'Unlink task')
    expect(m.data.timer.label).toBe('Focus')
  })
  it('adds a manual record from statistics and shows it in the totals', () => {
    let m = tap(start(), 'Focus statistics')
    expect(m.panel).toBe('focus/full/stats')
    m = tap(m, 'Add focus record')
    expect(m.panel).toBe('focus/full/stats/record')
    m = type(m, 'Start time (HH:MM, 24h)', '08:00')
    m = type(m, 'Minutes', '50')
    m = type(m, 'Label', 'Reading')
    m = tap(m, 'Save record')
    expect(m.panel).toBe('focus/full/stats')
    expect(m.data.timer.history).toEqual([
      { start: new Date(2026, 11, 12, 8, 0).getTime(), seconds: 3000, label: 'Reading' },
    ])
    const text = View.textOf(render(m))
    expect(text).toContain('50m')
    expect(text).toContain('Reading')
    m = tap(m, `Delete record 8:00 AM Reading`)
    expect(m.data.timer.history).toEqual([])
  })
  it('rejects a manual record that ends in the future or on an impossible date', () => {
    const f = { recDate: '2026-12-12', recStart: '09:30', recMinutes: '45', recLabel: '' }
    expect(recordFromFields(f, t0, 'Focus')).toBeNull()
    expect(recordFromFields({ ...f, recMinutes: '30' }, t0, 'Focus')).toMatchObject({
      seconds: 1800,
      label: 'Focus',
    })
    expect(recordFromFields({ ...f, recDate: '2026-02-30', recMinutes: '30' }, t0, 'Focus')).toBeNull()
  })
})
