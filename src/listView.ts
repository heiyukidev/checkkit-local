import type { Data, Prefs } from './model'

export const viewTypes = ['list', 'kanban'] as const
export const groupings = ['default', 'priority', 'date', 'list'] as const
export const sortings = ['default', 'priority', 'date', 'title'] as const
export type ViewType = (typeof viewTypes)[number]
export type Grouping = (typeof groupings)[number]
export type Sorting = (typeof sortings)[number]
export type ListView = {
  view: ViewType
  background: string | null
  group: Grouping
  sort: Sorting
}
type Saved = { board?: boolean; background?: string | null; group?: string; sort?: string }

/** TickTick offers no background on these lists. */
const withoutBackground = ['completed', 'skipped', 'trash']
export const hasBackground = (id: string) => !withoutBackground.includes(id)

const ownList = (data: Data, id: string) => data.lists.some((l) => l.id === id)

export const groupingsFor = (data: Data, id: string): readonly Grouping[] =>
  ownList(data, id) ? groupings.filter((g) => g !== 'list') : groupings

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const choice = <T extends string>(options: readonly T[], value: unknown) =>
  options.find((option) => option === value)
const saved = (prefs: Prefs, id: string): Record<string, unknown> => {
  const all = prefs.listViews
  const own = isRecord(all) ? all[id] : undefined
  return isRecord(own) ? own : {}
}
const color = (value: unknown) => (typeof value === 'string' && value ? value : null)

export function listView(data: Data, id: string): ListView {
  const own = saved(data.prefs, id)
  return {
    view: own.board === true ? 'kanban' : 'list',
    background: hasBackground(id) ? color(own.background) : null,
    group: choice(groupingsFor(data, id), own.group) ?? 'default',
    sort: choice(sortings, own.sort) ?? 'default',
  }
}

export function withListView(prefs: Prefs, id: string, change: Partial<ListView>): Prefs {
  const next: Saved = { ...saved(prefs, id) }
  if (change.view) next.board = change.view === 'kanban'
  if (change.background !== undefined) next.background = change.background
  if (change.group) next.group = change.group
  if (change.sort) next.sort = change.sort
  const all = isRecord(prefs.listViews) ? prefs.listViews : {}
  return { ...prefs, listViews: { ...all, [id]: next } }
}

export function moveListView(prefs: Prefs, id: string, destination?: string): Prefs {
  const views = prefs.listViews
  if (id === destination || !isRecord(views) || !Object.hasOwn(views, id)) return prefs
  const { [id]: view, ...rest } = views
  if (destination && !Object.hasOwn(rest, destination)) rest[destination] = view
  return { ...prefs, listViews: rest }
}
