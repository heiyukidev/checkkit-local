import type { Task } from './model'

/** TickTick stops adding subtasks below the fifth level. */
export const maxDepth = 5

export function parents(tasks: readonly Task[]): Map<string, string> {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const up = new Map<string, string>()
  for (const t of tasks) if (t.parent && byId.get(t.parent)?.list === t.list) up.set(t.id, t.parent)

  const visited = new Set<string>()
  for (const id of up.keys()) {
    if (visited.has(id)) continue
    const path = new Set<string>()
    let at: string | undefined = id
    while (at !== undefined && !visited.has(at)) {
      visited.add(at)
      path.add(at)
      at = up.get(at)
    }
    while (at !== undefined && path.has(at)) {
      const parent: string | undefined = up.get(at)
      up.delete(at)
      at = parent
    }
  }
  return up
}

function append<T>(map: Map<string, T[]>, id: string, value: T) {
  const bucket = map.get(id)
  if (bucket) bucket.push(value)
  else map.set(id, [value])
}

export function family(tasks: readonly Task[], ids: Iterable<string>): Set<string> {
  const children = new Map<string, string[]>()
  for (const [child, parent] of parents(tasks)) append(children, parent, child)
  const result = new Set(ids)
  const pending = [...result]
  while (pending.length)
    for (const child of children.get(pending.pop()!) ?? [])
      if (!result.has(child)) {
        result.add(child)
        pending.push(child)
      }
  return result
}

/** Move only live branches. A deleted child stays in its original list for Restore. */
export function moveBranches(tasks: Task[], roots: string[], list: string, section: string): Task[] {
  const ids = family(
    tasks.filter((t) => !t.deleted),
    roots,
  )
  return tasks.map((t) => {
    if (t.deleted && t.parent && ids.has(t.parent)) return { ...t, parent: undefined }
    if (t.deleted || !ids.has(t.id)) return t
    const parent = t.parent && ids.has(t.parent) ? t.parent : undefined
    return { ...t, list, section, parent }
  })
}

export function level(tasks: readonly Task[], id: string) {
  const up = parents(tasks)
  let n = 1
  for (let at = up.get(id); at !== undefined; at = up.get(at)) n++
  return n
}

export type TaskRow = {
  task: Task
  depth: number
  parent?: Task
  children: number
  expanded: boolean
  /** Screen rows this one covers: itself and every row shown below it. */
  span: number
  siblings: Task[]
}

export function nest(
  shown: readonly Task[],
  up: ReadonlyMap<string, string>,
  collapsed: (id: string) => boolean,
): TaskRow[] {
  const onScreen = new Set(shown.map((t) => t.id))
  const nearestVisibleParent = (id: string) => {
    let at = up.get(id)
    while (at !== undefined && !onScreen.has(at)) at = up.get(at)
    return at
  }
  const children = new Map<string, Task[]>()
  const roots: Task[] = []
  for (const t of shown) {
    const parent = nearestVisibleParent(t.id)
    if (parent === undefined) roots.push(t)
    else append(children, parent, t)
  }
  const rows: TaskRow[] = []
  const place = (siblings: Task[], depth: number, parent?: Task) => {
    for (const task of siblings) {
      const below = children.get(task.id) ?? []
      const expanded = !below.length || !collapsed(task.id)
      const row = { task, depth, parent, children: below.length, expanded, span: 1, siblings }
      const at = rows.push(row)
      if (expanded) place(below, depth + 1, task)
      row.span = rows.length - at + 1
    }
  }
  place(roots, 0)
  return rows
}

/**
 * How many siblings a drag over `moved` screen rows passes. A sibling with expanded subtasks covers several rows,
 * and the drag passes it once it crosses more than half of them.
 */
export function siblingSteps(rows: readonly TaskRow[], row: TaskRow, moved: number) {
  const span = new Map(rows.map((r) => [r.task.id, r.span]))
  const direction = Math.sign(moved)
  let left = Math.abs(moved),
    steps = 0
  for (
    let i = row.siblings.indexOf(row.task) + direction;
    left > 0 && i >= 0 && i < row.siblings.length;
    i += direction
  ) {
    const covered = span.get(row.siblings[i].id) ?? 1
    if (left * 2 < covered) break
    left -= covered
    steps++
  }
  return direction * steps
}
