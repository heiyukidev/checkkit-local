import { describe, it, expect } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch } from './app'
import { habitDetail, habits } from './habits'
import { fresh, initial } from './initial'
import type { Habit, Model, Msg, Patch } from './model'
import { ui } from './ui'

const t0 = new Date(2026, 11, 12, 10, 0).getTime() // Saturday, December 12, 2026
const today = '2026-12-12'
const habit = (over: Partial<Habit> = {}): Habit => ({
  id: 'water',
  name: 'Drink water',
  icon: '🥛',
  color: '#6dd0f9',
  goal: 3,
  unit: 'Cup',
  section: 'Others',
  start: '2026-11-01',
  days: [],
  logs: { [today]: 1 },
  quote: 'Stay moisturized',
  ...over,
})
const water = habit()

function model(over: Partial<Model> = {}, list: Habit[] = [water]): Model {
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
const find = (m: Model, id: string) => elements(m).find((n) => n.attrs.id === id)
function patchOf(m: Model, id: string, event = 'press'): Patch {
  const handler = find(m, id)?.handlers[event] as { patch: Patch } | undefined
  if (!handler) throw new Error(`No ${event} on "${id}"`)
  return handler.patch
}
const act = (m: Model, id: string, event = 'press') => applyPatch(m, patchOf(m, id, event))
const open = (m: Model, h = water) => applyPatch(m, habitDetail(h))
const onHistory = (m: Model) => text(m).includes('Monthly check-ins')

describe('habit progress front', () => {
  it('opens first in the habit colour with its title, quote, check-in pill and count', () => {
    const m = open(model())
    expect(onHistory(m)).toBe(false)
    const shown = text(m)
    for (const s of ['Drink water', 'Stay moisturized', '1 / 3 Cup']) expect(shown).toContain(s)
    const root = [...View.nodes(render(m))].find((n) => n._tag === 'Element') as View.Element<Msg>
    expect((root.props.style as { backgroundColor: string }).backgroundColor).toBe(water.color)
    for (const id of ['Back', 'Habit actions', 'Check in Drink water', 'Open history'])
      expect(find(m, id)).toBeDefined()
  })

  it('turns to history by the arrow or a swipe up and back by pulling the header down, keeping day and data', () => {
    const start = open(model({ date: '2026-12-10' }), water)
    for (const how of [
      ['Open history', 'press'],
      ['Habit history handle', 'swipeUp'],
    ] as const) {
      const hist = act(start, how[0], how[1])
      expect(onHistory(hist)).toBe(true)
      expect(hist.panel).toBe(start.panel)
      expect(hist.date).toBe('2026-12-10')
      expect(hist.data).toBe(start.data)
      expect(text(hist)).toContain('December 2026')
      const back = act(hist, 'Habit history header', 'swipeDown')
      expect(onHistory(back)).toBe(false)
      expect(back.date).toBe('2026-12-10')
      expect(back.data).toBe(start.data)
    }
  })

  it('provides a non-swipe Skip and Unskip on the same day without losing logs', () => {
    const start = open(model({}, [{ ...water, logs: {} }]))
    const skipped = act(act(start, 'Habit actions'), 'Skip this day')
    expect(skipped.data.habits[0].skips).toEqual([today])
    const restored = act(act(skipped, 'Habit actions'), 'Unskip this day')
    expect(restored.data.habits).toEqual(start.data.habits)
    expect(find(act(open(model()), 'Habit actions'), 'Skip this day')).toBeUndefined()
  })

  it('keeps the browsed month when returning from history', () => {
    let m = act(open(model()), 'Open history')
    m = act(m, 'Previous month')
    expect(text(m)).toContain('November 2026')
    m = act(act(m, 'Habit history header', 'swipeDown'), 'Open history')
    expect(text(m)).toContain('November 2026')
  })

  it('checks in the open day by tap or slide, and undoes at the goal', () => {
    let m = act(open(model()), 'Check in Drink water')
    expect(m.data.habits[0].logs[today]).toBe(2)
    m = act(m, 'Check in Drink water', 'swipeRight')
    expect(m.data.habits[0].logs[today]).toBe(3)
    expect(text(m)).toContain('3 / 3 Cup')
    expect(find(m, 'Undo Drink water')?.handlers.swipeRight).toBeUndefined()
    m = act(m, 'Undo Drink water')
    expect(m.data.habits[0].logs[today]).toBeUndefined()
  })

  it('refuses a future day and keeps the log prompt', () => {
    const tomorrow = open(model({ date: '2026-12-13' }))
    const future = act(tomorrow, 'Check in Drink water')
    expect(future.data).toBe(tomorrow.data)
    expect(future.date).toBe('2026-12-13')
    const prompt = habit({ logPrompt: true })
    const m = act(open(model({}, [prompt]), prompt), 'Check in Drink water')
    expect(m.panel).toBe('habits/full/detail/water/log/water/2026-12-12')
    expect(m.fields.amount).toBe('2')
    expect(find(m, 'Save log')).toBeDefined()
    expect(act(m, 'Cancel log').panel).toBe('habits/full/detail/water')
  })

  it('keeps back and the actions sheet on the front', () => {
    const fields = { back: 'habits/full/stats' }
    const m = model({ ...habitDetail(water), fields })
    expect(act(m, 'Back').panel).toBe('habits/full/stats')
    const more = act(m, 'Habit actions')
    expect(onHistory(more)).toBe(false)
    expect(text(more)).toContain('Edit habit details')
  })
})
