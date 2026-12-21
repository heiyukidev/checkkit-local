import { day, type Patch, type Tab } from './model'
import { listIcon } from './listSettings'
import type { Child, UI } from './ui'

/** Panels for the menus a tab bar hold opens above its button. */
export const tabMenus: Partial<Record<Tab, string>> = {
  tasks: 'tab/tasks',
  calendar: 'tab/calendar',
}
export const isTabMenu = (panel: string) => panel.startsWith('tab/')

// A16 at 450 dpi: a 551px card with 112px rows.
const menuWidth = 196
const barHeight = 58

/** Background and foreground of the menu. The reference stays dark in both themes. */
export const menuColors = (u: UI) =>
  u.c.dark ? { bg: '#242424', fg: '#ececec' } : { bg: '#3a3a3a', fg: '#ffffff' }

/** Dismisses a tab menu without touching the screen beneath it. */
export const closeTabMenu: Patch = { panel: '' }

/**
 * A dark rounded menu anchored above a tab's button, behind which a full screen
 * press dismisses it. Other tab menus (such as Calendar) reuse it.
 */
export function tabMenu(u: UI, tab: Tab, label: string, ...items: Child[]) {
  const { m, el, press } = u
  const tabs = m.data.prefs.tabs
  const width = m.width > 0 ? m.width : 360
  const slot = width / Math.max(tabs.length, 1)
  const anchor = Math.max(tabs.indexOf(tab), 0) * slot
  const left = Math.min(Math.max(anchor, 16), Math.max(width - menuWidth - 16, 16))
  return el(
    'view',
    { style: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 } },
    {},
    press('Dismiss ' + label, closeTabMenu, {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    }),
    el(
      'view',
      {
        accessibilityRole: 'menu',
        accessibilityLabel: label,
        testID: label,
        style: {
          position: 'absolute',
          bottom: barHeight + 6,
          left,
          width: menuWidth,
          paddingVertical: 10,
          borderRadius: 16,
          backgroundColor: menuColors(u).bg,
          elevation: 8,
        },
      },
      {},
      items,
    ),
  )
}

/** One shortcut row with its leading icon. */
export function tabMenuItem(u: UI, label: string, glyph: Child, patch: Patch, selected?: boolean) {
  return u.el(
    'press',
    {
      accessibilityRole: 'button',
      accessibilityLabel: 'Open ' + label,
      accessibilityState: selected === undefined ? undefined : { selected },
      testID: selected === undefined ? 'Open ' + label : label,
      style: { height: 40, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
    },
    { press: patch },
    glyph,
    u.text(
      label,
      16,
      selected ? u.c.blue : menuColors(u).fg,
      { flex: 1, fontWeight: '500' },
      { numberOfLines: 1 },
    ),
    selected && u.icon('Check', 17, u.c.blue),
  )
}

/** Holding the Tasks tab: jump straight to Today or Inbox from any tab. */
export function tasksShortcuts(u: UI) {
  const { m, c } = u
  const { bg, fg } = menuColors(u)
  // listIcon cuts its inner details out with the card color; use the menu's instead.
  const tinted: UI = { ...u, c: { ...c, card: bg } }
  const open = (list: string): Patch => ({
    tab: 'tasks',
    list,
    panel: '',
    drawer: false,
    fields: {},
    date: day(m.now),
    editor: null,
  })
  return tabMenu(
    u,
    'tasks',
    'Tasks shortcuts',
    tabMenuItem(u, 'Today', listIcon(tinted, 'today', fg), open('today')),
    tabMenuItem(u, 'Inbox', listIcon(tinted, 'inbox', fg), open('inbox')),
  )
}
