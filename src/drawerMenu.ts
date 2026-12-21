import type { Model, Patch, Prefs } from './model'

/** Fields that hold the drawer's list menu: the held entry and its pending delete confirmation. */
const menuFields = ['listMenu', 'listConfirm']

/** Ids of the lists a Task Owner pinned, in the order they were pinned. */
export function pinnedLists(prefs: Prefs): string[] {
  const saved = prefs.pinnedLists
  return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
}

export function togglePinnedList(prefs: Prefs, id: string): Prefs {
  const pinned = pinnedLists(prefs)
  return {
    ...prefs,
    pinnedLists: pinned.includes(id) ? pinned.filter((x) => x !== id) : [...pinned, id],
  }
}

/** Pinned lists come first. Each group keeps its saved order. */
export function pinnedFirst<T extends { id: string }>(lists: readonly T[], pinned: readonly string[]) {
  const set = new Set(pinned)
  return [...lists.filter((l) => set.has(l.id)), ...lists.filter((l) => !set.has(l.id))]
}

export function withoutListMenu(fields: Record<string, string>) {
  return Object.fromEntries(Object.entries(fields).filter(([key]) => !menuFields.includes(key)))
}

/** Back and the drawer closing dismiss an open list menu first and leave the drawer open. */
export function listMenuBack(m: Model): Patch | null {
  return m.drawer && menuFields.some((key) => m.fields[key])
    ? { fields: withoutListMenu(m.fields) }
    : null
}
