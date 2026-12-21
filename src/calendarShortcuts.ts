import { day, type Patch } from './model'
import type { Node, UI } from './ui'
import { viewOf, type CalendarView } from './calendarDates'
import { menuColors, tabMenu, tabMenuItem } from './tabShortcuts'

/** The hold menu's rows, top to bottom, as the reference lists them. */
export const shortcutViews: readonly [view: CalendarView, label: string, icon: string][] = [
  ['agenda', 'List', 'LayoutList'],
  ['year', 'Year', 'LayoutGrid'],
  ['month', 'Month', 'Calendar'],
  ['week', 'Week', 'CalendarRange'],
  ['threeDay', '3 Day', 'Columns3'],
  ['day', 'Day', 'Calendar1'],
]

/** The menu a hold on the Calendar tab opens above it: pick a layout and go straight to the calendar in it. */
export function calendarShortcuts(u: UI): Node {
  const { m, c, icon } = u
  const prefs = m.data.prefs
  const current = viewOf(prefs)
  const { fg } = menuColors(u)
  const open = (view: CalendarView): Patch => ({
    tab: 'calendar',
    panel: '',
    drawer: false,
    fields: {},
    editor: null,
    date: day(m.now),
    save: { prefs: { ...prefs, calendarView: view } },
  })
  return tabMenu(
    u,
    'calendar',
    'Calendar shortcuts',
    shortcutViews.map(([view, label, name]) =>
      tabMenuItem(
        u,
        label,
        icon(name, 18, view === current ? c.blue : fg),
        open(view),
        view === current,
      ),
    ),
  )
}
