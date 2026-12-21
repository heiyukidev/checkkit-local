import { moveListView } from './listView'
import { moveTo } from './recurrence'
import { addDays } from 'date-fns'
import { uid, day, toggleTask, type Patch, type Task, type Data } from './model'
import type { UI } from './ui'
import { family, parents } from './hierarchy'
/** Reorder only the visible peers. Hidden, pinned and unrelated tasks keep their slots. */
export function reorder(tasks: Task[], group: Task[], task: Task, steps: number): Task[] {
  const peers = group.filter((t) => !!t.pinned === !!task.pinned)
  const from = peers.indexOf(task)
  const to = Math.max(0, Math.min(peers.length - 1, from + steps))
  if (from < 0 || from === to) return tasks
  const slots = new Set(peers)
  peers.splice(from, 1)
  peers.splice(to, 0, task)
  let index = 0
  return tasks.map((t) => (slots.has(t) ? peers[index++] : t))
}

export type Filter = {
  id: string
  name: string
  list: string
  tag: string
  query: string
  priority: string
  when: string
}
export function matchesFilter(t: Task, f: Filter, now: number) {
  const today = day(now)
  if (f.list && t.list !== f.list) return false
  if (f.tag && !t.tags.some((tag) => tag.toLowerCase() === f.tag.toLowerCase())) return false
  if (f.priority && t.priority !== Number(f.priority)) return false
  if (f.query && ![t.title, t.notes].join(' ').toLowerCase().includes(f.query.toLowerCase()))
    return false
  switch (f.when) {
    case 'Today':
      return t.date === today
    case 'Overdue':
      return !t.completed && !!t.date && t.date < today
    case 'No Date':
      return !t.date
    case 'Next 7 Days':
      return !!t.date && t.date >= today && t.date < day(addDays(now, 7))
    default:
      return true
  }
}
export function renameTag(d: Data, old: string, name: string) {
  const update = (tags: string[]) => [
    ...new Set(tags.map((t) => (t === old ? name : t)).filter(Boolean)),
  ]
  const prefs = moveListView(d.prefs, '#' + old, name && '#' + name)
  return {
    prefs:
      prefs.calendarFilter === 'tag:' + old
        ? { ...prefs, calendarFilter: name && 'tag:' + name }
        : prefs,
    tags: update([...d.tags, old]),
    tasks: d.tasks.map((t) => ({ ...t, tags: update(t.tags) })),
    filters: d.filters?.map((f) => (f.tag === old ? { ...f, tag: name } : f)),
  }
}
export function filterEditor(u: UI) {
  const { m, c, text, box, row, press, button, input, sheet, close, el } = u
  const filters = m.data.filters ?? []
  const current = filters.find((f) => f.id === m.fields.id)
  const f: Filter = {
    id: current?.id ?? uid(filters, 'filter-' + m.now),
    name: '',
    list: '',
    tag: '',
    query: '',
    priority: '',
    when: '',
    ...current,
    ...Object.fromEntries(
      ['name', 'list', 'tag', 'query', 'priority', 'when']
        .filter((k) => k in m.fields)
        .map((k) => [k, m.fields[k]]),
    ),
  }
  const save: Patch = {
    ...close,
    list: f.id,
    save: {
      filters: [
        ...filters.filter((x) => x.id !== f.id),
        { ...f, name: f.name.trim(), tag: f.tag.replace(/^#/, '').trim() },
      ],
    },
  }
  const choices = (key: 'list' | 'priority' | 'when', options: [string, string][]) =>
    el(
      'scroll',
      {
        horizontal: true,
        showsHorizontalScrollIndicator: false,
        style: { maxHeight: 48 },
        keyboardShouldPersistTaps: 'handled',
      },
      {},
      options.map(([id, label]) =>
        press(
          label,
          { fieldsPatch: { [key]: id } },
          {
            backgroundColor: f[key] === id ? c.blue : c.line,
            borderRadius: 9,
            paddingHorizontal: 12,
            paddingVertical: 8,
            marginRight: 8,
            alignSelf: 'flex-start',
          },
          text(label, 15, f[key] === id ? '#ffffff' : c.text),
        ),
      ),
    )
  return sheet(
    close,
    row(
      { marginBottom: 8 },
      text(current ? 'Edit Filter' : 'New Filter', 19, c.text, { fontWeight: 'bold', flex: 1 }),
      button('Check', 'Save filter', f.name.trim() ? save : {}, f.name.trim() ? c.blue : c.sub),
    ),
    el(
      'scroll',
      { style: { maxHeight: m.height * 0.62 }, keyboardShouldPersistTaps: 'handled' },
      {},
      input(
        f.name,
        'Filter name',
        (name) => ({ fieldsPatch: { name } }),
        { height: 48 },
        { autoFocus: !current },
      ),
      input(f.query, 'Contains text', (query) => ({ fieldsPatch: { query } }), { height: 48 }),
      input(f.tag, 'Tag', (tag) => ({ fieldsPatch: { tag } }), { height: 48 }),
      ...(['list', 'when', 'priority'] as const).map((key, i) =>
        box(
          { marginTop: 16 },
          text(['List', 'Date', 'Priority'][i], 14, c.sub, { marginBottom: 10 }),
          key === 'list'
            ? choices(key, [
                ['', 'All lists'],
                ...m.data.lists
                  .filter((l) => !l.archived || l.id === f.list)
                  .map((l) => [l.id, l.name] as [string, string]),
              ])
            : key === 'when'
              ? choices(key, [
                  ['', 'Any'],
                  ...['Today', 'Overdue', 'Next 7 Days', 'No Date'].map(
                    (s) => [s, s] as [string, string],
                  ),
                ])
              : choices(key, [
                  ['', 'Any'],
                  ['3', 'High'],
                  ['2', 'Medium'],
                  ['1', 'Low'],
                  ['0', 'None'],
                ]),
        ),
      ),
      current &&
        press(
          'Remove filter',
          {
            ...close,
            list: 'inbox',
            save: {
              filters: filters.filter((x) => x.id !== current.id),
              prefs: moveListView(m.data.prefs, current.id),
            },
          },
          { paddingVertical: 16 },
          text('Remove filter', 16, c.red),
        ),
    ),
  )
}
export function arrange(
  tasks: Task[],
  ids: string[],
  action: 'complete' | 'trash' | 'today' | 'restore' | 'purge',
  now: number,
) {
  const targets = new Set(ids)
  if (action === 'complete')
    return tasks.reduce(
      (updated, t) => (targets.has(t.id) && !t.completed ? toggleTask(updated, t, now) : updated),
      tasks,
    )
  if (action === 'today') return tasks.map((t) => (targets.has(t.id) ? moveTo(t, day(now)) : t))
  if (action === 'purge') {
    const removed = family(
      tasks.filter((t) => t.deleted),
      targets,
    )
    return tasks
      .filter((t) => !removed.has(t.id))
      .map((t) => (t.parent && removed.has(t.parent) ? { ...t, parent: undefined } : t))
  }
  const below = family(tasks, targets)
  if (action === 'trash') {
    const used = new Set(tasks.map((t) => t.deleted))
    let deleted = now
    while (used.has(deleted)) deleted++
    return tasks.map((t) => (below.has(t.id) && !t.deleted ? { ...t, deleted } : t))
  }
  const up = parents(tasks)
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const trashedTogether = (child: string, parent: string) =>
    byId.get(child)?.deleted === byId.get(parent)?.deleted
  const memo = new Map<string, boolean>()
  const restores = (id: string): boolean => {
    if (targets.has(id)) return true
    if (memo.has(id)) return memo.get(id)!
    const parent = up.get(id)
    const result =
      parent !== undefined && below.has(parent) && restores(parent) && trashedTogether(id, parent)
    memo.set(id, result)
    return result
  }
  return tasks.map((t) => {
    if (!below.has(t.id) || !restores(t.id)) return t
    const parentDeleted = t.parent && !restores(t.parent) && !!byId.get(t.parent)?.deleted
    return { ...t, deleted: undefined, parent: parentDeleted ? undefined : t.parent }
  })
}

export function trashTask(tasks: Task[], task: Task, now: number): Patch {
  return {
    save: { tasks: arrange(tasks, [task.id], 'trash', now) },
    undo: { tasks, expires: now + 5000 },
  }
}
