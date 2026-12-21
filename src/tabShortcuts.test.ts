import { describe, expect, it } from 'vitest'
import { View } from 'effect/ui'
import { applyPatch, back, render } from './app'
import { fresh, initial } from './initial'
import type { Model, Msg, Tab } from './model'
import { ui, type Node } from './ui'

const { makeHelper } = View as unknown as {
  makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0]
}
const now = new Date(2026, 11, 12, 10, 0).getTime()
function model(over: Partial<Model> = {}): Model {
  const m = initial({ ...fresh(now), onboarded: true }, now)
  return { ...m, width: 360, height: 780, list: 'inbox', ...over }
}
const view = (m: Model): Node => render(ui(makeHelper({}, undefined), m))
const elements = (m: Model) =>
  [...View.nodes(view(m))].filter((n): n is View.Element<Msg> => n._tag === 'Element')
const find = (m: Model, id: string) => {
  const node = elements(m).find((n) => n.props.testID === id)
  if (!node) throw new Error(`No "${id}"`)
  return node
}
const has = (m: Model, id: string) => elements(m).some((n) => n.props.testID === id)
const patchOf = (m: Model, id: string, event = 'press') => {
  const handler = find(m, id).handlers[event]
  if (!handler) throw new Error(`No ${event} on ${id}`)
  return (handler as Msg).patch
}
const act = (m: Model, id: string, event = 'press') => applyPatch(m, patchOf(m, id, event))
const hold = (m: Model) => act(m, 'Tasks tab', 'longPress')

describe('Tasks tab hold', () => {
  it('opens the Today and Inbox menu above the Tasks button without changing data', () => {
    const m = model()
    const held = hold(m)
    expect(held.panel).toBe('tab/tasks')
    expect(held.tab).toBe('tasks')
    expect(held.data).toBe(m.data)
    const menu = find(held, 'Tasks shortcuts')
    expect(menu.props.accessibilityRole).toBe('menu')
    expect(menu.props.style).toMatchObject({ position: 'absolute', width: 196, borderRadius: 16 })
    const style = menu.props.style as { left: number; bottom: number; paddingVertical: number }
    // Tasks is the first of five tabs on a 360pt screen: its slot is centered at 36pt.
    expect(style.left).toBe(16)
    expect(style.bottom).toBeGreaterThanOrEqual(58)
    // Two 40pt rows plus padding on both edges.
    expect(2 * 40 + 2 * style.paddingVertical).toBe(100)
    for (const label of ['Today', 'Inbox']) {
      const item = find(held, 'Open ' + label)
      expect(item.props).toMatchObject({
        accessibilityRole: 'button',
        accessibilityLabel: 'Open ' + label,
      })
      expect(item.props.style).toMatchObject({ height: 40 })
      const caption = [...View.nodes(item)].find(
        (n): n is View.Element<Msg> =>
          n._tag === 'Element' && n.tag === 'text' && View.textOf(n) === label,
      )
      expect(caption?.props.style).toMatchObject({ fontSize: 16 })
    }
    expect(View.textOf(view(held))).toContain('Today')
  })

  it('opens from another tab and leaves that screen showing beneath it', () => {
    const m = model({ tab: 'focus', fields: { month: '2026-11' } })
    const held = hold(m)
    expect(held).toMatchObject({ tab: 'focus', panel: 'tab/tasks', fields: { month: '2026-11' } })
    expect(has(held, 'Open Today')).toBe(true)
    expect(View.textOf(view(held))).toBe(
      View.textOf(view(m)) + View.textOf(find(held, 'Tasks shortcuts')),
    )
  })

  it.each([
    ['Today', 'today'],
    ['Inbox', 'inbox'],
  ])('%s switches to that Tasks list from any tab', (label, list) => {
    for (const tab of ['tasks', 'calendar', 'habits'] as Tab[]) {
      const m = model({ tab, list: 'all' })
      const opened = act(hold(m), 'Open ' + label)
      expect(opened).toMatchObject({ tab: 'tasks', list, panel: '', drawer: false, editor: null })
      expect(opened.data).toBe(m.data)
      expect(has(opened, 'Tasks shortcuts')).toBe(false)
    }
  })

  it('dismisses with an outside tap or back and keeps the current screen and list', () => {
    const m = model({ tab: 'calendar', list: 'work' })
    const held = hold(m)
    const outside = act(held, 'Dismiss Tasks shortcuts')
    expect(outside).toMatchObject({ tab: 'calendar', list: 'work', panel: '' })
    expect(outside.data).toBe(m.data)
    expect(has(outside, 'Tasks shortcuts')).toBe(false)
    const backed = applyPatch(held, { action: 'back' })
    expect(backed).toMatchObject({ tab: 'calendar', list: 'work', panel: '' })
    expect(back(held)).toMatchObject({ panel: '' })
  })

  it('keeps a plain tap on the Tasks tab as navigation', () => {
    const opened = act(model({ tab: 'habits' }), 'Tasks tab')
    expect(opened).toMatchObject({ tab: 'tasks', panel: '' })
  })

  it('follows the theme and keeps the icons cut out against the menu', () => {
    for (const theme of ['light', 'dark'] as const) {
      const m = hold(model({ data: { ...model().data, prefs: { ...model().data.prefs, theme } } }))
      const bg = (find(m, 'Tasks shortcuts').props.style as { backgroundColor: string }).backgroundColor
      expect(bg).toBe(theme === 'dark' ? '#242424' : '#3a3a3a')
      const today = find(m, 'Open Today')
      const date = [...View.nodes(today)].find(
        (n): n is View.Element<Msg> =>
          n._tag === 'Element' && n.tag === 'text' && View.textOf(n) === '12',
      )
      expect(date?.props.style).toMatchObject({ color: bg })
    }
  })

  it('anchors over Tasks wherever it sits in the bar and stays on screen', () => {
    const base = model()
    const prefs = { ...base.data.prefs, tabs: ['calendar', 'focus', 'tasks'] as Tab[] }
    const m = hold(model({ data: { ...base.data, prefs } }))
    // Third of three slots on 360pt: clamped to leave 16pt at the edge.
    expect((find(m, 'Tasks shortcuts').props.style as { left: number }).left).toBe(360 - 196 - 16)
  })

  it('does not replace another open panel', () => {
    const m = model({ tab: 'focus', panel: 'focus/menu' })
    expect(find(m, 'Tasks tab').handlers.longPress).toBeUndefined()
  })

  it('reserves the Calendar hold for its own menu', () => {
    const held = act(model({ tab: 'tasks' }), 'Calendar tab', 'longPress')
    expect(held.panel).toBe('tab/calendar')
    expect(has(held, 'Calendar shortcuts')).toBe(true)
    expect(has(held, 'Tasks shortcuts')).toBe(false)
    expect(find(model(), 'Focus tab').handlers.longPress).toBeUndefined()
  })
})
