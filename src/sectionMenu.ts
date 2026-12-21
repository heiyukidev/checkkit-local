import { blankTask, type Data, type List, type Model, type Patch, type Task } from './model'
import type { Child, Events, Node, UI } from './ui'
import { moveBranches } from './hierarchy'
import { listView } from './listView'

/** The hold menu on a named section header, sized to the Galaxy A16 reference. */
export const sectionMenu = { panel: 'sectionMenu', width: 203, height: 343, row: 46 } as const
const panels = ['sectionMenu', 'sectionName', 'sectionMove', 'sectionDelete']
const collapseKey = (list: string, section: string) => JSON.stringify([list, section])

// Position from the visible header, including after a vertical scroll or a Kanban pan.
// Keyboard and headless events may have no touch coordinates.
export function sectionHold(m: Model, list: List | undefined, key: string): Events['longPress'] {
  if (
    !list ||
    m.panel === 'select' ||
    listView(m.data, m.list).group !== 'default' ||
    !list.sections.includes(key)
  )
    return undefined
  return (left = 16, top = 104) => {
    const below = top + 41
    const above = top - sectionMenu.height
    const y = below + sectionMenu.height <= m.height - 32 || above < 48 ? below : above
    const clamp = (n: number, min: number, max: number) =>
      String(Math.round(Math.max(min, Math.min(n, max))))
    return {
      panel: sectionMenu.panel,
      fields: {
        section: key,
        top: clamp(y, 48, m.height - sectionMenu.height - 32),
        left: clamp(left, 8, m.width - sectionMenu.width - 8),
      },
    }
  }
}

const inSection = (list: List, section: string) => (t: Task) =>
  t.list === list.id && t.section === section

/** Renames a section in its list and on every task filed under it, trashed ones included. */
export function renameSection(d: Data, list: List, old: string, name: string): Partial<Data> {
  const filed = inSection(list, old)
  return {
    lists: d.lists.map((l) =>
      l.id === list.id ? { ...l, sections: l.sections.map((s) => (s === old ? name : s)) } : l,
    ),
    tasks: d.tasks.map((t) => (filed(t) ? { ...t, section: name } : t)),
  }
}

/** Adds an empty section directly above or below another one. */
export function insertSection(
  d: Data,
  list: List,
  next: string,
  name: string,
  where: 'above' | 'below',
): Partial<Data> {
  const at = list.sections.indexOf(next) + (where === 'below' ? 1 : 0)
  return {
    lists: d.lists.map((l) =>
      l.id === list.id
        ? { ...l, sections: [...l.sections.slice(0, at), name, ...l.sections.slice(at)] }
        : l,
    ),
  }
}

/**
 * Moves a section with every task filed under it, and each task's subtasks, to another list.
 * The target keeps an existing section of that name, so the moved tasks join it.
 */
export function moveSection(d: Data, list: List, section: string, target: List): Partial<Data> {
  const filed = inSection(list, section)
  const roots = d.tasks.filter((t) => filed(t) && !t.deleted).map((t) => t.id)
  return {
    lists: d.lists.map((l) =>
      l.id === list.id
        ? { ...l, sections: l.sections.filter((s) => s !== section) }
        : l.id === target.id && !l.sections.includes(section)
          ? { ...l, sections: [...l.sections, section] }
          : l,
    ),
    tasks: moveBranches(d.tasks, roots, target.id, section).map((t) =>
      filed(t) ? { ...t, section: '' } : t,
    ),
  }
}

/** Removing a section in either menu keeps its tasks in the list. */
export function deleteSection(d: Data, list: List, section: string): Partial<Data> {
  const filed = inSection(list, section)
  return {
    lists: d.lists.map((l) =>
      l.id === list.id ? { ...l, sections: l.sections.filter((s) => s !== section) } : l,
    ),
    tasks: d.tasks.map((t) => (filed(t) ? { ...t, section: '' } : t)),
  }
}

/** The section menu and the sheets it opens, or nothing when another panel is open. */
export function sectionPanels(u: UI, list: List | undefined): Node | undefined {
  const { m, c, el, box, row, text, icon, input, button, press, sheet, close } = u
  const { fields: f, panel: p, data: d } = m
  if (!panels.includes(p)) return undefined
  const section = f.section ?? ''
  // A section renamed or removed elsewhere leaves nothing to act on.
  if (!list || !list.sections.includes(section))
    return el(
      'modal',
      { transparent: true, visible: true },
      { close },
      press('Dismiss', close, { flex: 1 }),
    )
  const key = collapseKey(list.id, section)
  const heading = (s: string) => text(s, 19, c.text, { fontWeight: 'bold', marginBottom: 15 })
  const sheetItem = (img: string, label: string, patch: Patch, color = c.text) =>
    press(
      label,
      patch,
      { height: 44, flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 6 },
      icon(img, 19, color),
      text(label, 16, color, { flex: 1 }),
    )
  if (p === 'sectionMenu') {
    const draft = blankTask(Math.max(m.now, (d.tasks[0]?.created || 0) + 1), list.id)
    draft.section = section
    const flip = { style: { transform: [{ scaleY: -1 }] } }
    const entry = (img: string, label: string, patch: Patch, color = c.text, extra = {}): Child =>
      press(
        label,
        patch,
        {
          height: sectionMenu.row,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 14,
        },
        icon(img, 19, color, extra),
        text(label, 16, color, { flex: 1 }, { numberOfLines: 1, adjustsFontSizeToFit: true }),
      )
    const name = (mode: 'edit' | 'above' | 'below'): Patch => ({
      panel: 'sectionName',
      fields: { section, mode, ...(mode === 'edit' ? { name: section } : {}) },
    })
    return el(
      'modal',
      {
        transparent: true,
        visible: true,
        animationType: 'fade',
        statusBarTranslucent: true,
        navigationBarTranslucent: true,
      },
      { close },
      el(
        'view',
        { style: { flex: 1 } },
        {},
        box(
          { flex: 1 },
          press('Dismiss', close, { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }),
          el(
            'view',
            {
              testID: 'Section menu',
              accessibilityLabel: section + ' section menu',
              style: {
                position: 'absolute',
                top: Number(f.top) || 0,
                left: Number(f.left) || 16,
                width: sectionMenu.width,
                height: sectionMenu.height,
                borderRadius: 16,
                paddingVertical: (sectionMenu.height - 7 * sectionMenu.row) / 2,
                backgroundColor: c.dark ? '#242424' : c.card,
                borderWidth: c.dark ? 0 : 1,
                borderColor: c.line,
                elevation: 8,
                shadowColor: '#000',
                shadowOpacity: 0.3,
                shadowRadius: 12,
              },
            },
            {},
            entry('Pencil', 'Edit Section', name('edit')),
            entry('Plus', 'Add Task', { editor: draft, quick: true, panel: '', fields: {} }),
            entry('ArrowUpToLine', 'Add Section Above', name('above')),
            entry('ArrowUpToLine', 'Add Section Below', name('below'), c.text, flip),
            entry('FolderInput', 'Move to', { panel: 'sectionMove', fields: { section } }),
            entry('Layers', 'Manage Section', { panel: 'section', fields: {} }),
            entry('Trash2', 'Delete', { panel: 'sectionDelete', fields: { section } }, c.red),
          ),
        ),
      ),
    )
  }
  if (p === 'sectionName') {
    const mode = f.mode === 'above' || f.mode === 'below' ? f.mode : 'edit'
    const value = (f.name ?? '').trim()
    const unchanged = mode === 'edit' && value === section
    const valid = !!value && (unchanged || !list.sections.includes(value))
    const save: Patch = !valid
      ? {}
      : unchanged
        ? close
        : mode === 'edit'
          ? {
              ...close,
              save: renameSection(d, list, section, value),
              collapsed: m.collapsed.map((k) => (k === key ? collapseKey(list.id, value) : k)),
            }
          : { ...close, save: insertSection(d, list, section, value, mode) }
    return sheet(
      close,
      heading(mode === 'edit' ? 'Edit Section' : 'Add Section'),
      row(
        { gap: 12 },
        input(
          f.name ?? '',
          'Section name',
          (name) => ({ fieldsPatch: { name } }),
          { height: 52, flex: 1 },
          { autoFocus: true },
          { submit: valid ? save : undefined },
        ),
        button('Check', 'Save section', save, valid ? c.blue : c.sub),
      ),
      !!value &&
        !valid &&
        text('A section with this name already exists.', 14, c.sub, { marginTop: 4 }),
    )
  }
  if (p === 'sectionMove') {
    const targets = d.lists.filter((l) => !l.archived && l.id !== list.id)
    return sheet(
      close,
      heading('Move to'),
      targets.length
        ? targets.map((l) =>
            sheetItem('Folder', [l.icon, l.name].filter(Boolean).join(' '), {
              ...close,
              save: moveSection(d, list, section, l),
              collapsed: m.collapsed.filter((k) => k !== key),
            }),
          )
        : text('No other lists to move this section to.', 15, c.sub),
    )
  }
  const count = d.tasks.filter((t) => inSection(list, section)(t) && !t.deleted).length
  return sheet(
    close,
    heading('Delete section?'),
    text(
      count
        ? `"${section}" will be removed. Its ${count === 1 ? 'task stays' : count + ' tasks stay'} in this list.`
        : `"${section}" has no tasks.`,
      15,
      c.sub,
      { marginBottom: 12 },
    ),
    sheetItem('X', 'Cancel', close),
    sheetItem(
      'Trash2',
      'Delete section',
      {
        ...close,
        save: deleteSection(d, list, section),
        collapsed: m.collapsed.filter((k) => k !== key),
      },
      c.red,
    ),
  )
}
