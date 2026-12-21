import { View } from 'effect/ui'
import { describe, expect, it } from 'vitest'
import { applyPatch } from './app'
import { DISMISS, editor } from './editor'
import { blankTask, type List, type Model, type Msg, type Task } from './model'
import { ui, type Node } from './ui'

// Saturday 12 December 2026, 22:00 local time.
const now = new Date(2026, 11, 12, 22, 0).getTime()
const lists: List[] = [
  { id: 'inbox', name: 'Inbox', icon: '', color: '#4772fa', sections: [] },
  { id: 'work', name: 'Work', icon: '💼', color: '#4772fa', sections: [] },
]
const milk: Task = {
  ...blankTask(now - 1000, 'inbox'),
  id: 'milk',
  title: 'Buy milk',
  date: '2026-12-13',
}

function model(over: Partial<Model> = {}): Model {
  return {
    data: {
      version: 1,
      onboarded: true,
      tasks: [milk],
      lists,
      tags: [],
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
    list: 'inbox',
    date: '2026-12-12',
    drawer: false,
    editor: milk,
    quick: false,
    panel: '',
    fields: {},
    collapsed: [],
    error: '',
    width: 411,
    height: 802,
    ...over,
  } as Model
}

const helper = (
  View as unknown as { makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0] }
).makeHelper({}, undefined)
type El = Extract<Node, { _tag: 'Element' }>
const elements = (m: Model) =>
  [...View.nodes(editor(ui(helper, m)))].filter((n): n is El => n._tag === 'Element')
const find = (m: Model, id: string) => elements(m).find((n) => n.attrs.id === id)
const fire = (m: Model, id: string, event = 'press') => {
  const handler = find(m, id)?.handlers[event]
  if (!handler) throw new Error(`No ${event} on ${id}`)
  return applyPatch(m, (handler as Msg).patch)
}
const type = (m: Model, id: string, value: string) =>
  applyPatch(m, (find(m, id)!.handlers.change as (v: unknown) => Msg)(value).patch)

describe('task detail header pull', () => {
  it('pulls down to close the detail exactly as Back does, keeping the edit', () => {
    const edited = type(model(), 'Title', 'Buy oat milk')
    const pulled = fire(edited, 'Task header', 'swipeDown')
    expect(pulled).toEqual(fire(edited, 'Dismiss'))
    expect(pulled).toMatchObject({ editor: null, panel: '', fields: {} })
    expect(pulled.data.tasks.find((t) => t.id === 'milk')?.title).toBe('Buy oat milk')
    expect(find(model(), 'Task header')!.handlers.swipeDown).toEqual(
      expect.objectContaining({ patch: DISMISS }),
    )
  })

  it('keeps taps on the list selector, priority and menu, and leaves the body scroll alone', () => {
    const m = model()
    const header = find(m, 'Task header')!
    expect(header.handlers.press).toBeUndefined()
    expect(header.handlers.swipeUp).toBeUndefined()
    expect(fire(m, 'List').panel).toBe('editor/list')
    expect(fire(m, 'Priority').panel).toBe('editor/priority')
    expect(fire(m, 'More').panel).toBe('editor/menu')
    const scroll = elements(m).find((n) => n.tag === 'scroll')!
    expect(Object.keys(scroll.handlers)).not.toContain('swipeDown')
  })

  it('leaves the pull to the priority popover while it is open', () => {
    const open = fire(model(), 'Priority')
    expect(find(open, 'Task header')!.handlers.swipeDown).toBeUndefined()
  })

  it('drags left into the list selector to open Move exactly as tapping List does, keeping the edit', () => {
    const edited = type(model(), 'Title', 'Buy oat milk')
    const header = find(edited, 'Task header')!
    expect(header.handlers.swipeLeft).toEqual(find(edited, 'List')!.handlers.press)
    const dragged = fire(edited, 'Task header', 'swipeLeft')
    expect(dragged).toEqual(fire(edited, 'List'))
    expect(dragged.panel).toBe('editor/list')
    expect(dragged.editor?.title).toBe('Buy oat milk')
    expect(dragged.data.tasks.find((t) => t.id === 'milk')?.list).toBe('inbox')
    expect(header.handlers.swipeRight).toBeUndefined()
    expect(find(edited, 'Title')!.handlers.change).toBeDefined()
  })

  it('leaves the drag to the priority popover while it is open, and other pickers replace the header', () => {
    expect(find(fire(model(), 'Priority'), 'Task header')!.handlers.swipeLeft).toBeUndefined()
    expect(find(fire(model(), 'More'), 'Task header')).toBeUndefined()
    expect(find(fire(model(), 'List'), 'Task header')).toBeUndefined()
  })

  it('does not add the pull to quick add', () => {
    expect(find(model({ quick: true, editor: blankTask(now, 'inbox') }), 'Task header')).toBeUndefined()
  })
})
