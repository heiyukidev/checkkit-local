import { describe, it, expect } from 'vitest'
import { View } from 'effect/ui'
import { fresh, initial } from './initial'
import { ui, type Node } from './ui'
import type { Model, Msg, Patch } from './model'
import { settings, onboarding, toggleTab, moveTabUp, finishOnboarding } from './settings'

const now = Date.UTC(2026, 11, 12, 9)
const model = (over: Partial<Model> = {}): Model => ({ ...initial(fresh(now), now), ...over })
// makeHelper is exported at runtime but left out of effect's typings; it is the helper a component view receives.
const { makeHelper } = View as unknown as {
  makeHelper: <M, P>(props: P, elements: undefined) => View.Helper<M, P>
}
const helper = () => makeHelper<Msg, {}>({}, undefined)
const render = (view: typeof settings, m: Model) => view(ui(helper(), m))
function find(root: Node, label: string) {
  for (const n of View.nodes(root)) if (n._tag === 'Element' && n.props.testID === label) return n
  throw new Error('No element ' + label)
}
const tap = (root: Node, label: string) => (find(root, label).handlers.press as Msg).patch
/** Applies a patch the way the parent does: fieldsPatch merges into fields, save shallow-merges Data, the rest shallow-merges Model. */
function apply(m: Model, { save, fieldsPatch, action: _, ...rest }: Patch): Model {
  return {
    ...m,
    ...rest,
    fields: { ...(rest.fields ?? m.fields), ...fieldsPatch },
    data: { ...m.data, ...save },
  }
}

describe('Settings', () => {
  it('lists only offline settings, with a local profile and no premium or cloud rows', () => {
    const text = View.textOf(render(settings, model({ tab: 'settings' })))
    for (const label of [
      'Settings',
      'Checkkit',
      'On this device',
      'Tab Bar',
      'Appearance',
      'Date & Time',
      'General',
      'Export data',
      'Erase all data',
    ])
      expect(text).toContain(label)
    for (const label of ['Premium', 'Upgrade', 'Integrations', 'Sign in', 'Sync', 'AI Features'])
      expect(text).not.toContain(label)
  })
  it('exports directly, and erases only after a confirmation', () => {
    const m = model({ tab: 'settings' })
    expect(tap(render(settings, m), 'Export data')).toEqual({ action: 'export' })
    const asking = apply(m, tap(render(settings, m), 'Erase all data'))
    expect(asking.panel).toBe('settings/erase')
    const sheet = render(settings, asking)
    expect(View.textOf(sheet)).toContain('cannot be undone')
    expect(tap(sheet, 'Cancel erase')).toEqual({ panel: '', fields: {} })
    expect(tap(sheet, 'Erase everything')).toEqual({ panel: '', fields: {}, action: 'erase' })
  })
  it('opens each subpage full screen and comes back', () => {
    const m = model({ tab: 'settings' })
    for (const [row, panel, title] of [
      ['Profile', 'profile', 'Profile'],
      ['Tab Bar', 'tabbar', 'Tab Bar'],
      ['Appearance', 'appearance', 'Appearance'],
      ['Date & Time', 'datetime', 'Date & Time'],
      ['General', 'general', 'General'],
    ]) {
      const opened = apply(m, tap(render(settings, m), row!))
      expect(opened.panel).toBe('settings/full/' + panel)
      const page = render(settings, opened)
      expect(View.textOf(page)).toContain(title)
      expect(tap(page, 'Back')).toEqual({ panel: '', fields: {} })
    }
  })
  it('renames the local profile', () => {
    const m = model({ panel: 'settings/full/profile' })
    const input = find(render(settings, m), 'Your name')
    const patch = (input.handlers.change as (v: string) => Msg)('Alex').patch
    expect(apply(m, patch).data.prefs).toEqual({ ...m.data.prefs, name: 'Alex' })
  })
  it('adds the matrix and countdown tabs before Settings, reorders, and keeps Tasks and Settings', () => {
    let m = model({ panel: 'settings/full/tabbar' })
    m = apply(m, tap(render(settings, m), 'Show Matrix'))
    m = apply(m, tap(render(settings, m), 'Show Countdown'))
    expect(m.data.prefs.tabs).toEqual([
      'tasks',
      'calendar',
      'focus',
      'habits',
      'matrix',
      'countdown',
      'settings',
    ])
    m = apply(m, tap(render(settings, m), 'Move Matrix up'))
    expect(m.data.prefs.tabs).toEqual([
      'tasks',
      'calendar',
      'focus',
      'matrix',
      'habits',
      'countdown',
      'settings',
    ])
    m = apply(m, tap(render(settings, m), 'Show Calendar'))
    expect(m.data.prefs.tabs).not.toContain('calendar')
    expect(() => find(render(settings, m), 'Show Tasks')).toThrow()
    expect(() => find(render(settings, m), 'Show Settings')).toThrow()
    expect(toggleTab(['tasks', 'settings'], 'settings')).toEqual(['tasks', 'settings'])
    expect(moveTabUp(['tasks', 'habits', 'settings'], 'settings')).toEqual([
      'tasks',
      'habits',
      'settings',
    ])
  })
  it('changes theme, accent, week start, time format and list display', () => {
    let m = model({ panel: 'settings/full/appearance' })
    m = apply(m, tap(render(settings, m), 'Theme Light'))
    m = apply(m, tap(render(settings, m), 'Accent Green'))
    m = apply(
      { ...m, panel: 'settings/full/datetime' },
      tap(render(settings, { ...m, panel: 'settings/full/datetime' }), 'Week starts Monday'),
    )
    m = apply(m, tap(render(settings, m), '24-hour time'))
    m = apply(
      { ...m, panel: 'settings/full/general' },
      tap(render(settings, { ...m, panel: 'settings/full/general' }), 'Show completed tasks'),
    )
    m = apply(m, tap(render(settings, m), 'Show habits in Today'))
    expect(m.data.prefs).toMatchObject({
      theme: 'light',
      accent: '#3fae7a',
      weekStart: 1,
      time24: true,
      showCompleted: false,
      showHabit: false,
      name: 'Checkkit',
    })
    expect(ui(helper(), m).c.bg).toBe('#f5f5f5')
  })
})

describe('Onboarding', () => {
  it('walks the three steps and applies features, lists and theme', () => {
    let m = model()
    let screen = render(onboarding, m)
    expect(View.textOf(screen)).toContain('Choose the features you need')
    for (const label of [
      'Task',
      'Calendar',
      'Eisenhower Matrix',
      'Pomodoro',
      'Habit Tracker',
      'Countdown',
    ])
      find(screen, label)
    expect(find(screen, 'Task').handlers.press).toBeUndefined()
    m = apply(m, tap(screen, 'Eisenhower Matrix'))
    m = apply(m, tap(render(onboarding, m), 'Habit Tracker'))
    m = apply(m, tap(render(onboarding, m), 'Continue'))
    screen = render(onboarding, m)
    expect(View.textOf(screen)).toContain('Choose the lists you need')
    for (const label of ['Work', 'Personal', 'Shopping', 'Learning', 'Wish List', 'Fitness'])
      find(screen, label)
    m = apply(m, tap(screen, 'Personal'))
    m = apply(m, tap(render(onboarding, m), 'Shopping'))
    m = apply(m, tap(render(onboarding, m), 'Continue'))
    screen = render(onboarding, m)
    expect(View.textOf(screen)).toContain('Choose your favorite theme')
    m = apply(m, tap(screen, 'Theme Sage'))
    m = apply(m, tap(render(onboarding, m), 'Continue'))
    expect(m.data.onboarded).toBe(true)
    expect(m.fields).toEqual({})
    expect(m.data.prefs).toMatchObject({
      tabs: ['tasks', 'calendar', 'matrix', 'focus', 'settings'],
      theme: 'system',
      accent: '#3fae7a',
    })
    expect(m.data.lists.map((l) => l.id)).toEqual(['inbox', 'work', 'shopping', 'welcome'])
    expect(m.data.lists.find((l) => l.id === 'shopping')).toMatchObject({
      name: 'Shopping',
      icon: '🛒',
      sections: [],
    })
    expect(m.data.tasks).toHaveLength(fresh(now).tasks.length)
  })
  it('goes back a step, and moves tasks out of a dropped list into Inbox', () => {
    let m = model({ fields: { onboardStep: '1' } })
    expect(tap(render(onboarding, m), 'Previous step')).toEqual({ fieldsPatch: { onboardStep: '0' } })
    const task = { ...m.data.tasks[0]!, id: 'w1', list: 'work' }
    m = { ...m, list: 'work', data: { ...m.data, tasks: [task, ...m.data.tasks] } }
    const patch = finishOnboarding({ ...m, fields: { onboardLists: 'personal' } })
    expect(patch.save?.tasks?.find((t) => t.id === 'w1')?.list).toBe('inbox')
    expect(patch.list).toBe('inbox')
    expect(patch.save?.lists?.map((l) => l.id)).toEqual(['inbox', 'personal', 'welcome'])
  })
})
