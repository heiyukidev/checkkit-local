import { addDays, parseISO } from 'date-fns'
import { day, type Model, type Patch, type Task } from './model'
import { moveTo } from './recurrence'
import { arrange } from './organize'
import { moveBranches } from './hierarchy'
import { moveFromRow, scheduleFromRow } from './editor'
import type { Child, Node, UI } from './ui'

/**
 * Selection mode, shared by every screen that lists tasks. A hold on a live task enters it with that task
 * checked. The header counts selections and a toolbar replaces the tab bar until Back or an action ends it.
 * Its sheets live in `fields.selectMenu` so they close without ending the selection.
 */
export const selectPanel = 'select'
type Menu = 'date' | 'move' | 'more'

export const selecting = (m: Model) => m.panel === selectPanel
export const selectionOf = (m: Model) => (m.fields.selection || '').split(',').filter(Boolean)
export const isSelected = (m: Model, id: string) => selecting(m) && selectionOf(m).includes(id)
export const enterSelection = (id: string): Patch => ({ panel: selectPanel, fields: { selection: id } })
export const exitSelection: Patch = { panel: '', fields: {} }

export function toggleSelection(m: Model, id: string): Patch {
  const ids = selectionOf(m)
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  return { fieldsPatch: { selection: next.join(',') } }
}
export function sectionSelection(m: Model, ids: readonly string[]) {
  const selected = new Set(selectionOf(m))
  const all = ids.length > 0 && ids.every((id) => selected.has(id))
  for (const id of ids) {
    if (all) selected.delete(id)
    else selected.add(id)
  }
  return { all, patch: { fieldsPatch: { selection: Array.from(selected).join(',') } } }
}

/** Select All covers the given ids, the ones the screen shows; once all are checked it clears them. */
export function selectAllToggle(m: Model, all: readonly string[]): { all: boolean; patch: Patch } {
  const ids = new Set(selectionOf(m))
  const everything = all.length > 0 && all.every((id) => ids.has(id))
  return {
    all: everything,
    patch: { fieldsPatch: { selection: everything ? '' : all.join(','), selectMenu: '' } },
  }
}
/** Back while a selection sheet is open closes only the sheet. */
export function selectionBack(m: Model): Patch | null {
  if (!selecting(m)) return null
  return m.fields.selectMenu ? { fieldsPatch: { selectMenu: '' } } : exitSelection
}

const chosen = (m: Model) => {
  const ids = new Set(selectionOf(m))
  return m.data.tasks.filter((t) => ids.has(t.id) && !t.deleted)
}
/** Ends the selection with the tasks saved, offering Undo with the previous notebook tasks. */
const commit = (m: Model, tasks: Task[]): Patch => ({
  ...exitSelection,
  save: { tasks },
  undo: { tasks: m.data.tasks, expires: m.now + 5000 },
})
const open = (menu: Menu): Patch => ({ fieldsPatch: { selectMenu: menu } })

export function selectionDate(m: Model): Patch | null {
  const picked = chosen(m)
  if (picked.length === 0) return null
  return picked.length === 1 ? scheduleFromRow(picked[0]) : open('date')
}
export function selectionMove(m: Model): Patch | null {
  const picked = chosen(m)
  if (picked.length === 0) return null
  return picked.length === 1 ? moveFromRow(picked[0]) : open('move')
}
export function selectionTrash(m: Model): Patch | null {
  const picked = chosen(m)
  if (picked.length === 0) return null
  return commit(
    m,
    arrange(
      m.data.tasks,
      picked.map((t) => t.id),
      'trash',
      m.now,
    ),
  )
}
/** One task keeps its full options sheet (Edit, Pin, Won't Do, Duplicate); several get the bulk sheet. */
export function selectionMore(m: Model): Patch | null {
  const picked = chosen(m)
  if (picked.length === 0) return null
  return picked.length === 1 && m.tab === 'tasks'
    ? { panel: 'options', fields: { id: picked[0].id } }
    : open('more')
}

export function scheduleSelection(m: Model, date: string): Patch {
  const ids = new Set(chosen(m).map((t) => t.id))
  return commit(
    m,
    m.data.tasks.map((t) => (ids.has(t.id) ? moveTo(t, date) : t)),
  )
}
export function moveSelection(m: Model, list: string): Patch {
  const roots = chosen(m)
    .filter((t) => t.list !== list)
    .map((t) => t.id)
  return commit(m, moveBranches(m.data.tasks, roots, list, ''))
}
export function completeSelection(m: Model): Patch {
  return commit(
    m,
    arrange(
      m.data.tasks,
      chosen(m).map((t) => t.id),
      'complete',
      m.now,
    ),
  )
}
/** Pins every selected task unless all of them already are, then unpins them. */
export function pinSelection(m: Model): Patch {
  const picked = chosen(m)
  const pin = picked.some((t) => !t.pinned)
  const ids = new Set(picked.map((t) => t.id))
  return commit(
    m,
    m.data.tasks.map((t) => (ids.has(t.id) ? { ...t, pinned: pin || undefined } : t)),
  )
}

/** The selection circle that replaces a row's checkbox: a filled accent circle with a check when selected. */
export function selectionCheck(u: UI, on: boolean): Node {
  const { box, icon, c } = u
  return box(
    {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: on ? 0 : 1.5,
      borderColor: c.muted,
      backgroundColor: on ? c.blue : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    on && icon('Check', 14, 'white', { strokeWidth: 3 }),
  )
}

/** The header that replaces a screen's title while selecting: a back arrow and the count. */
export function selectionHeader(u: UI): Node {
  const { m, row, button, text, c } = u
  return row(
    { height: 56, paddingLeft: 4, paddingRight: 2, gap: 2 },
    button('ArrowLeft', 'Close selection', exitSelection),
    text(
      selectionOf(m).length + ' Selected',
      20,
      c.text,
      { fontWeight: '700', flex: 1 },
      {
        numberOfLines: 1,
      },
    ),
  )
}

/** The bottom toolbar that replaces the tab bar: Select All, then Date, Move, Trash and More. */
export function selectionToolbar(u: UI, all: readonly string[]): Node {
  const { m, el, row, text, icon, c } = u
  const toggle = selectAllToggle(m, all)
  const action = (name: string, label: string, patch: Patch | null) =>
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: label,
        accessibilityState: { disabled: !patch },
        disabled: !patch,
        testID: label,
        style: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
      },
      patch ? { press: patch } : {},
      icon(name, 22, patch ? c.text : c.muted),
    )
  return row(
    { height: 58, paddingLeft: 12, paddingRight: 4, backgroundColor: c.bg },
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: toggle.all ? 'Deselect All' : 'Select All',
        testID: toggle.all ? 'Deselect All' : 'Select All',
        style: { height: 48, justifyContent: 'center', flex: 1 },
      },
      { press: toggle.patch },
      text(toggle.all ? 'Deselect All' : 'Select All', 16, c.blue),
    ),
    action('CalendarDays', 'Date selected', selectionDate(m)),
    action('FolderInput', 'Move selected', selectionMove(m)),
    action('Trash2', 'Trash selected', selectionTrash(m)),
    action('EllipsisVertical', 'More for selected', selectionMore(m)),
  )
}

/** The sheet a toolbar action opened for several tasks, or null when none is open. */
export function selectionSheet(u: UI): Node | null {
  const { m, el, text, icon, c, sheet } = u
  const menu = m.fields.selectMenu as Menu | undefined
  if (!selecting(m) || !menu || chosen(m).length === 0) return null
  const dismiss: Patch = { fieldsPatch: { selectMenu: '' } }
  const item = (name: string, label: string, patch: Patch) =>
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: label,
        testID: label,
        style: { height: 44, flexDirection: 'row', gap: 12, alignItems: 'center' },
      },
      { press: patch },
      icon(name, 20, c.sub),
      text(label, 16),
    )
  const heading = (s: string) => text(s, 19, c.text, { fontWeight: 'bold', marginBottom: 15 })
  const today = day(m.now)
  let monday = addDays(parseISO(today), 1)
  while (monday.getDay() !== 1) monday = addDays(monday, 1)
  const items: Child[] =
    menu === 'date'
      ? [
          heading('Date'),
          item('Sun', 'Today', scheduleSelection(m, today)),
          item('Sunrise', 'Tomorrow', scheduleSelection(m, day(addDays(parseISO(today), 1)))),
          item('CalendarArrowUp', 'Next Monday', scheduleSelection(m, day(monday))),
        ]
      : menu === 'move'
        ? [
            heading('Move to'),
            m.data.lists
              .filter((l) => !l.archived)
              .map((l) =>
                item('List', [l.icon, l.name].filter(Boolean).join(' '), moveSelection(m, l.id)),
              ),
          ]
        : [
            item('CircleCheck', 'Done', completeSelection(m)),
            item('Pin', chosen(m).some((t) => !t.pinned) ? 'Pin' : 'Unpin', pinSelection(m)),
          ]
  return sheet(dismiss, items)
}
