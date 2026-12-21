import { blankTask, type Model, type Patch } from './model'

export type Shortcut = 'today' | 'add'

export function widgetShortcut(url: string, appId: string | null): Shortcut | undefined {
  if (!appId) return
  if (url === appId + '://widget/today') return 'today'
  if (url === appId + '://widget/add') return 'add'
}

export function openShortcut(m: Model, shortcut: Shortcut): Patch {
  if (m.busy || m.recovery || m.editor || m.panel) return {}
  if (!m.data.onboarded) return { pendingShortcut: shortcut }
  return {
    tab: 'tasks',
    drawer: false,
    fields: {},
    pendingShortcut: undefined,
    list: shortcut === 'today' ? 'today' : 'inbox',
    editor: shortcut === 'add' ? blankTask(m.now) : null,
    quick: shortcut === 'add',
  }
}
