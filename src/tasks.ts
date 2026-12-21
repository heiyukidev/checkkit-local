import { togglePin, swipeTray, swipeColors } from './rowSwipe'
import { addDays, format, parseISO } from 'date-fns'
import {
  tasksInOpenLists,
  blankTask,
  uid,
  day,
  toggleTask,
  type Model,
  type Patch,
  type Task,
  type List,
} from './model'
import type { UI, Events, Node, Child } from './ui'
import { habitDetail, habitIcon } from './habits'
import { habitSwipeRow } from './habitSwipes'
import { drawerFraction, labeledActions } from './swipe'
import { pinnedFirst, pinnedLists, togglePinnedList, withoutListMenu } from './drawerMenu'
import { moveFromRow, scheduleFromRow } from './editor'
import { sectionHold, sectionPanels } from './sectionMenu'
import { habitDue, habitSkipped } from './habits-logic'
import { arrange, filterEditor, matchesFilter, renameTag, reorder, trashTask } from './organize'
import { maxDepth, nest, parents, siblingSteps, type TaskRow } from './hierarchy'
import {
  enterSelection,
  isSelected,
  selecting as isSelecting,
  selectionCheck,
  sectionSelection,
  selectionHeader,
  selectionSheet,
  selectionToolbar,
  toggleSelection,
} from './taskSelection'
import {
  groupingsFor,
  hasBackground,
  listView,
  sortings,
  viewTypes,
  withListView,
  type ListView,
} from './listView'
import {
  allTags,
  listIcon,
  bottomLists,
  listManager,
  listSettings,
  manageLists,
  smart,
  topLists,
  visibility,
} from './listSettings'
const tomorrow = (m: Model) => day(addDays(m.now, 1))
export function visible(m: Model, id = m.list) {
  const today = day(m.now)
  const filter = m.data.filters?.find((f) => f.id === id)
  if (id === 'trash') return m.data.tasks.filter((t) => t.deleted)
  return tasksInOpenLists(m.data).filter((t) => {
    if (t.deleted) return false
    if (filter) return matchesFilter(t, filter, m.now)
    if (id === 'skipped') return !!t.completed && !!t.skipped
    if (id === 'completed') return !!t.completed && !t.skipped
    if (id === 'notes') return t.kind === 'note'
    if (id === 'all') return true
    if (id === 'today') return t.completed ? day(t.completed) === today : !!t.date && t.date <= today
    if (id === 'tomorrow') return t.date === tomorrow(m)
    if (id === 'week') return !!t.date && t.date >= today && t.date < day(addDays(m.now, 7))
    if (id.startsWith('#')) return t.tags.includes(id.slice(1))
    return t.list === id
  })
}
const title = (l: List) => [l.icon, l.name].filter(Boolean).join(' ')
function taskRow(u: UI, t: Task, tree?: TaskRow, dragRows?: TaskRow[]): Node {
  const { m, c, el, row, box, text, icon, press } = u
  const depth = Math.min(tree?.depth ?? 0, maxDepth - 1)
  const expanded = tree?.expanded ?? true
  const collapseKey = 'task:' + t.id
  const done = !!t.completed
  const color = done ? c.muted : [c.muted, c.blue, '#f9b147', c.red][t.priority]
  const date =
    t.date === day(m.now)
      ? 'Today'
      : t.date === tomorrow(m)
        ? 'Tomorrow'
        : t.date
          ? format(parseISO(t.date), 'MMM d')
          : ''
  const selecting = isSelecting(m)
  const options: Patch = { panel: t.deleted ? 'restore' : 'options', fields: { id: t.id } }
  const check: Patch = t.deleted
    ? options
    : selecting
      ? toggleSelection(m, t.id)
      : {
          save: { tasks: toggleTask(m.data.tasks, t, m.now) },
          undo: { tasks: m.data.tasks, expires: m.now + 5000 },
        }
  const edit: Patch =
    t.deleted || selecting ? check : { editor: t, quick: false, panel: '', fields: {} }
  // A live row in a list reveals short actions behind it; Trash, selection and Kanban keep plain rows.
  const board = !!tree && listView(m.data, m.list).view === 'kanban'
  const actions = !t.deleted && !selecting && !board
  const schedule = scheduleFromRow(t)
  const labels = labeledActions(m.width - 32)
  const action = (
    label: string,
    name: string,
    color: string,
    patch: Patch | (() => Patch),
    weight?: number,
  ) =>
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: label + ' ' + t.title,
        testID: 'Swipe ' + label + ' ' + t.title,
        style: {
          flex: labels && weight ? weight : 1,
          height: 36,
          borderRadius: 18,
          backgroundColor: color,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
        },
        hitSlop: { top: 4, bottom: 4 },
      },
      { press: patch },
      icon(name, 16, 'white'),
      labels &&
        weight !== undefined &&
        text(label, 11, 'white', { flexShrink: 1 }, { numberOfLines: 1, adjustsFontSizeToFit: true }),
    )
  const details = m.data.prefs.details
  const subtitle = [
    t.tags.map((s) => '#' + s).join(' '),
    t.checks.length ? t.checks.filter((x) => x.done).length + '/' + t.checks.length : '',
    details ? t.notes : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return el(
    'view',
    {
      key: t.id,
      className: 'flex-row items-center',
      style: {
        minHeight: 44,
        paddingLeft: 6 + depth * 24,
        paddingRight: tree?.children ? 0 : 16,
        opacity: done ? 0.53 : 1,
      },
      ...(actions ? { swipeActions: true } : {}),
    },
    selecting || (board && !t.deleted)
      ? {}
      : { swipeRight: check, swipeLeft: actions ? schedule : options },
    press(
      (selecting
        ? isSelected(m, t.id)
          ? 'Deselect '
          : 'Select '
        : t.deleted
          ? 'Restore '
          : done
            ? 'Reopen '
            : 'Complete ') + t.title,
      check,
      { width: 41, height: 44, alignItems: 'center', justifyContent: 'center' },
      selecting && !t.deleted
        ? selectionCheck(u, isSelected(m, t.id))
        : t.kind === 'note'
          ? icon('FileText', 18, color)
          : box(
              {
                width: 16,
                height: 16,
                borderWidth: 1.35,
                borderRadius: 5,
                borderColor: color,
                backgroundColor: done ? color : 'transparent',
                justifyContent: 'center',
                alignItems: 'center',
              },
              done && icon(t.skipped ? 'X' : 'Check', 14, c.card, { strokeWidth: 3 }),
            ),
    ),
    el(
      'press',
      {
        testID: 'Open ' + t.title,
        accessibilityLabel: t.title,
        accessibilityHint: tree?.parent ? 'Subtask of ' + (tree.parent.title || 'Untitled') : undefined,
        style: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 6 },
      },
      {
        press: edit,
        // A hold without dragging selects a live task; in Trash it still opens Restore.
        longPress: t.deleted ? options : selecting ? check : enterSelection(t.id),
        drag:
          tree && dragRows && tree.siblings.length > 1 && !t.deleted && !selecting && !details
            ? (_, dy) => {
                const tasks = reorder(
                  m.data.tasks,
                  tree.siblings,
                  t,
                  siblingSteps(dragRows, tree, Math.round(dy / 44)),
                )
                return tasks === m.data.tasks
                  ? {}
                  : { save: { tasks }, undo: { tasks: m.data.tasks, expires: m.now + 5000 } }
              }
            : undefined,
      },
      row(
        { gap: 6 },
        t.pinned && icon('Pin', 14, c.blue),
        text(t.title, 16, c.text, { flex: 1 }, { numberOfLines: details ? 3 : 1 }),
        date
          ? box(
              { alignItems: 'flex-end', gap: 2 },
              text(date, 13, t.date! < day(m.now) ? c.red : c.blue),
              t.reminder !== null && icon('AlarmClock', 12, c.muted),
            )
          : t.notes
            ? icon('SquareMenu', 13, c.muted)
            : null,
      ),
      !!subtitle && text(subtitle, 13, c.sub, { marginTop: 3 }, { numberOfLines: 2 }),
    ),
    !selecting &&
      !!tree?.children &&
      el(
        'press',
        {
          accessibilityRole: 'button',
          accessibilityLabel: (expanded ? 'Collapse ' : 'Expand ') + t.title,
          accessibilityHint: tree.children + (tree.children === 1 ? ' subtask' : ' subtasks'),
          accessibilityState: { expanded },
          testID: (expanded ? 'Collapse ' : 'Expand ') + t.title,
          style: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
        },
        {
          press: {
            collapsed: expanded
              ? [...m.collapsed, collapseKey]
              : m.collapsed.filter((k) => k !== collapseKey),
          },
        },
        icon(expanded ? 'ChevronDown' : 'ChevronRight', 16, c.muted),
      ),
    actions &&
      swipeTray(
        u,
        'swipe-right',
        0,
        done
          ? action('Reopen', 'RotateCw', swipeColors.pin, check)
          : action('Done', 'Check', swipeColors.done, check),
        action(t.pinned ? 'Unpin' : 'Pin', t.pinned ? 'PinOff' : 'ArrowUpToLine', swipeColors.pin, () =>
          togglePin(m.data.tasks, t),
        ),
      ),
    actions &&
      swipeTray(
        u,
        'swipe-left',
        2,
        action('Move', 'FolderInput', swipeColors.move, moveFromRow(t), 73),
        action('Delete', 'Trash2', swipeColors.delete, () => trashTask(m.data.tasks, t, m.now), 76),
        action('Date', 'CalendarDays', swipeColors.date, schedule, 68),
      ),
  )
}
function group(
  u: UI,
  key: string,
  children: Child[],
  count: number,
  hold?: Events['longPress'],
  visibleIds: string[] = [],
) {
  const { m, c, el, text, icon } = u
  const groupId = JSON.stringify([m.list, key])
  const closed = m.collapsed.includes(groupId)
  const ids = isSelecting(m) && !closed ? visibleIds : []
  const { all, patch } = sectionSelection(m, ids)
  const label = (ids.length ? (all ? 'Deselect section ' : 'Select section ') : 'Toggle ') + key
  // Kanban columns scroll sideways, so only list sections take header pulls. A pull that
  // matches the current state still claims the swipe, so it never reaches the drawer.
  const pulls =
    isSelecting(m) || listView(m.data, m.list).view === 'kanban'
      ? {}
      : {
          swipeLeft: closed ? {} : { collapsed: [...m.collapsed, groupId] },
          swipeRight: closed ? { collapsed: m.collapsed.filter((k) => k !== groupId) } : {},
        }
  return el(
    'view',
    {
      key,
      style: {
        backgroundColor: c.card,
        borderRadius: 15,
        overflow: 'hidden',
        marginTop: 10,
        paddingBottom: closed ? 0 : 2,
      },
    },
    {},
    el(
      'view',
      {},
      pulls,
      // A named section also opens its menu on a hold; virtual groups only toggle.
      el(
        'press',
        {
          accessibilityRole: 'button',
          accessibilityLabel: label,
          testID: label,
          style: {
            height: 41,
            paddingHorizontal: 18,
          },
        },
        {
          press: ids.length
            ? patch
            : {
                collapsed: closed
                  ? m.collapsed.filter((k) => k !== groupId)
                  : [...m.collapsed, groupId],
              },
          longPress: hold,
        },
        // Keep long-press coordinates relative to the header even over its text.
        el(
          'view',
          {
            pointerEvents: 'none',
            style: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
          },
          {},
          ids.length > 0 && selectionCheck(u, all),
          text(key, 16, key === 'Completed' ? c.muted : c.text, { fontWeight: '600', flex: 1 }),
          text(String(count), 13, c.muted),
          !ids.length && icon(closed ? 'ChevronRight' : 'ChevronDown', 15, c.muted),
        ),
      ),
    ),
    !closed && children,
  )
}
export function tasks(u: UI) {
  if (u.m.panel === listSettings) return listManager(u)
  const { m, c, el, box, text, button, fab, press, icon, row } = u
  const list = m.data.lists.find((l) => l.id === m.list)
  const name = list
    ? title(list)
    : (smart[m.list] ?? m.data.filters?.find((f) => f.id === m.list)?.name ?? m.list)
  const groups = new Map<string, Task[]>()
  const view = listView(m.data, m.list)
  const sort = view.sort
  const up = parents(m.data.tasks)
  const shownIds: string[] = []
  const taskGroup = (key: string, section: Task[], draggable = false, hold?: Events['longPress']) => {
    const rows = nest(section, up, (id) => m.collapsed.includes('task:' + id))
    const ids = rows.map((r) => r.task.id)
    if (!m.collapsed.includes(JSON.stringify([m.list, key]))) shownIds.push(...ids)
    return group(
      u,
      key,
      rows.map((r) => taskRow(u, r.task, r, draggable ? rows : undefined)),
      section.length,
      hold,
      ids,
    )
  }
  const ordered = visible(m).sort(
    (a, b) =>
      Number(!!b.pinned) - Number(!!a.pinned) ||
      (sort === 'priority'
        ? b.priority - a.priority
        : sort === 'date'
          ? (a.date || 'z').localeCompare(b.date || 'z')
          : sort === 'title'
            ? a.title.localeCompare(b.title)
            : 0),
  )
  const completed: Task[] = []
  const skipped: Task[] = []
  const keyFor = (t: Task) =>
    view.group === 'priority'
      ? ['No Priority', 'Low Priority', 'Medium Priority', 'High Priority'][t.priority]
      : view.group === 'date'
        ? t.date || 'No Date'
        : view.group === 'list'
          ? m.data.lists.find((l) => l.id === t.list)?.name || 'Tasks'
          : t.section && list
            ? t.section
            : m.list === 'today' && t.date && t.date < day(m.now)
              ? 'Overdue'
              : m.list === 'week' && t.date
                ? format(parseISO(t.date), 'EEE, MMM d')
                : 'Tasks'
  for (const t of ordered) {
    if (t.completed && m.list !== 'trash') {
      if (t.skipped) skipped.push(t)
      else completed.push(t)
      continue
    }
    const k = keyFor(t)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(t)
  }
  if (list && view.group === 'default')
    for (const k of list.sections) if (!groups.has(k)) groups.set(k, [])
  const blocks = [...groups]
    .sort(([a], [b]) => (list?.sections.indexOf(a) ?? 0) - (list?.sections.indexOf(b) ?? 0))
    .map(([k, ts]) => taskGroup(k, ts, sort === 'default', sectionHold(m, list, k)))
  const habits =
    !isSelecting(m) && m.list === 'today' && m.data.prefs.showHabit
      ? m.data.habits.filter(
          (h) =>
            habitDue(h, day(m.now), m.data.prefs.weekStart) ||
            (!h.archived && habitSkipped(h, day(m.now))),
        )
      : []
  if (habits.length)
    blocks.push(
      group(
        u,
        'Habit',
        habits.map((h) =>
          habitSwipeRow(
            u,
            h,
            day(m.now),
            press(
              'View ' + h.name,
              { ...habitDetail(h), date: day(m.now) },
              {
                flexDirection: 'row',
                gap: 12,
                alignItems: 'center',
                paddingHorizontal: 15,
                height: 50,
              },
              habitIcon(u, h, 30),
              text(h.name, 17, c.text, { flex: 1 }),
              box(
                { alignItems: 'flex-end' },
                text(habitSkipped(h, day(m.now)) ? 'Skipped' : 'Today', 14, c.blue),
                icon('Clock', 12, c.sub),
              ),
            ),
            'today',
          ),
        ),
        habits.length,
      ),
    )
  if (completed.length && (m.data.prefs.showCompleted || m.list === 'completed'))
    blocks.push(taskGroup('Completed', completed))
  if (skipped.length && (m.data.prefs.showCompleted || m.list === 'skipped'))
    blocks.push(taskGroup("Won't Do", skipped))
  const draft = blankTask(
    Math.max(m.now, (m.data.tasks[0]?.created || 0) + 1),
    list?.id,
    m.list === 'today' || m.list === 'week' ? day(m.now) : m.list === 'tomorrow' ? tomorrow(m) : null,
  )
  draft.section = list?.sections[0] ?? ''
  if (m.list.startsWith('#')) draft.tags = [m.list.slice(1)]
  if (m.list === 'notes') draft.kind = 'note'
  const selecting = isSelecting(m)
  const board = view.view === 'kanban'
  // A pull at the top of the list re-reads the clock, as the app tick does: no reload, no sync.
  const pull = {
    testID: 'Task list',
    refreshLabel: 'Refresh tasks',
    refreshColor: c.blue,
    refreshBackground: c.card,
  }
  const refresh = { refresh: (now: number): Patch => ({ action: 'tick', now }) }
  const empty = box(
    { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 15 },
    icon('ListChecks', 60, c.muted),
    text(m.list === 'today' ? 'Enjoy your day!' : 'No tasks', 17, c.sub),
  )
  return el(
    'view',
    {
      testID: 'Task page',
      className: 'flex-1',
      style: {
        backgroundColor: view.background ?? c.bg,
      },
    },
    {},
    selecting
      ? selectionHeader(u)
      : row(
          { height: 56, paddingLeft: 4, paddingRight: 2, gap: 2 },
          button('Menu', 'Lists', { drawer: true }),
          text(name, 20, c.text, { fontWeight: '700', flex: 1 }, { numberOfLines: 1 }),
          m.list === 'today' && button('Lightbulb', 'Suggestions', { panel: 'suggest' }),
          button('EllipsisVertical', 'List options', { panel: 'menu' }),
        ),
    blocks.length
      ? el(
          'scroll',
          {
            key: m.list + String(board),
            horizontal: board,
            style: { flex: 1 },
            contentContainerStyle: { paddingHorizontal: 16, paddingBottom: 100 },
            showsVerticalScrollIndicator: false,
            ...(board ? {} : pull),
          },
          board ? {} : refresh,
          board
            ? blocks.map((b) =>
                box({ width: m.width * 0.78, marginRight: 12 }, el('scroll', {}, {}, b)),
              )
            : blocks,
        )
      : board
        ? empty
        : el(
            'scroll',
            {
              key: m.list + ' empty',
              style: { flex: 1 },
              contentContainerStyle: { flexGrow: 1 },
              showsVerticalScrollIndicator: false,
              ...pull,
            },
            refresh,
            empty,
          ),
    selecting
      ? selectionToolbar(u, shownIds)
      : !m.editor &&
          !['trash', 'completed', 'skipped'].includes(m.list) &&
          fab('Add task', { editor: draft, quick: true, panel: '', fields: {} }),
    !m.editor && m.panel && !selecting ? panels(u, list) : null,
    !m.editor && selectionSheet(u),
  )
}
export function drawer(u: UI) {
  const { m, c, el, box, row, text, press: tap, icon, scroll } = u
  const { prefs } = m.data
  // A held entry shows its menu over the open drawer. Any tap outside the menu only dismisses it.
  const held = m.fields.listMenu
  const dismiss: Patch = { fields: withoutListMenu(m.fields) }
  const hide: Patch = { drawer: false, fields: withoutListMenu(m.fields) }
  const press: typeof tap = (label, patch, ...rest) => tap(label, held ? dismiss : patch, ...rest)
  const actionStyle = { height: 48, width: 39, alignItems: 'center', justifyContent: 'center' } as const
  const tags = allTags(m)
  const pinned = pinnedLists(prefs)
  const show = (id: string, nonempty: boolean) => {
    const mode = visibility(prefs, id)
    return mode === 'Show' || (mode === 'Show if not empty' && nonempty)
  }
  const shown = (id: string) => {
    if (!smart[id]) return true
    const items = visible(m, id)
    return show(id, bottomLists.includes(id) ? items.length > 0 : items.some((t) => !t.completed))
  }
  const lists = m.data.lists.filter((l) => l.id !== 'inbox' && !l.archived)
  const folders = [...new Set(lists.flatMap((l) => (l.folder ? [l.folder] : [])))]
  const inFolder = (folder?: string) =>
    pinnedFirst(
      lists.filter((l) => (l.folder || undefined) === folder),
      pinned,
    )
  const order = [
    ...topLists,
    ...inFolder().map((l) => l.id),
    ...folders.flatMap((f) =>
      m.collapsed.includes('folder:' + f) ? [] : inFolder(f).map((l) => l.id),
    ),
    ...(m.data.filters ?? []).map((f) => f.id),
    ...(show('tags', tags.length > 0) ? tags.map((tag) => '#' + tag) : []),
    ...bottomLists,
  ].filter(shown)
  const target = m.data.lists.find((l) => l.id === held && l.id !== 'inbox')
  // Smart lists other than Inbox keep their settings in Customize lists. Others use their editor.
  const edit = (id: string): Patch =>
    smart[id] && id !== 'inbox'
      ? { ...manageLists, fields: { view: 'Smart Lists', choice: id } }
      : { ...hide, panel: 'editList', fields: { id } }
  const menuItem = (label: string, name: string, patch: Patch, color = c.text) =>
    tap(
      label + ' list',
      patch,
      { height: 40, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 14 },
      icon(name, 18, color),
      text(label, 15, color),
    )
  const menu = (id: string) => {
    // Rows near the end open upward so the menu stays inside the scroll content.
    const up = order.indexOf(id) >= Math.max(order.length - 3, 4)
    return box(
      {
        position: 'absolute',
        right: 22,
        ...(up ? { bottom: 40 } : { top: 40 }),
        minWidth: 160,
        paddingVertical: 10,
        borderRadius: 14,
        backgroundColor: c.dark ? '#242424' : c.card,
        elevation: 8,
        shadowColor: '#000',
        shadowOpacity: 0.25,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
      },
      menuItem('Edit', 'Pencil', edit(id)),
      target &&
        menuItem(pinned.includes(id) ? 'Unpin' : 'Pin', pinned.includes(id) ? 'PinOff' : 'Pin', {
          ...dismiss,
          save: { prefs: togglePinnedList(prefs, id) },
        }),
      target && menuItem('Delete', 'Trash2', { fields: { ...dismiss.fields, listConfirm: id } }, c.red),
    )
  }
  const confirming = m.data.lists.find((l) => l.id === m.fields.listConfirm && l.id !== 'inbox')
  // Delete archives the list. Its tasks stay saved and Customize lists can restore it.
  const confirm = (l: List) => {
    const count = m.data.tasks.filter((t) => t.list === l.id && !t.deleted).length
    return el(
      'modal',
      {
        transparent: true,
        visible: true,
        animationType: 'fade',
        statusBarTranslucent: true,
        navigationBarTranslucent: true,
      },
      { close: dismiss },
      box(
        { flex: 1, justifyContent: 'center', backgroundColor: '#0009' },
        tap('Dismiss delete list', dismiss, {
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
        }),
        box(
          {
            marginHorizontal: 30,
            paddingHorizontal: 24,
            paddingVertical: 20,
            borderRadius: 21,
            backgroundColor: c.dark ? '#242424' : c.card,
            gap: 10,
          },
          text('Delete ' + l.name + '?', 17, c.text, { fontWeight: '600' }),
          text(
            (count ? `Its ${count} ${count === 1 ? 'task stays' : 'tasks stay'} saved. ` : '') +
              'Archiving pauses reminders. Restore this list in Customize lists.',
            15,
            c.sub,
          ),
          row(
            { justifyContent: 'flex-end', gap: 24, paddingTop: 10 },
            tap(
              'Cancel delete list',
              dismiss,
              { padding: 4 },
              text('Cancel', 16, c.blue, { fontWeight: '600' }),
            ),
            tap(
              'Confirm delete list',
              {
                fields: withoutListMenu(m.fields),
                save: {
                  lists: m.data.lists.map((x) => (x.id === l.id ? { ...x, archived: true } : x)),
                },
                ...(m.list === l.id ? { list: 'inbox' } : {}),
              },
              { padding: 4 },
              text('Delete', 16, c.red, { fontWeight: '600' }),
            ),
          ),
        ),
      ),
    )
  }
  const entry = (id: string, label: string, emoji?: string) => {
    if (!shown(id)) return null
    const count = visible(m, id).filter((t) => !t.completed).length
    const item = el(
      'press',
      {
        key: id,
        testID: 'List ' + label,
        accessibilityLabel: label,
        style: {
          height: 46,
          paddingHorizontal: 15,
          marginHorizontal: 12,
          borderRadius: 14,
          backgroundColor: id === m.list ? c.blue + '33' : 'transparent',
          flexDirection: 'row',
          gap: 14,
          alignItems: 'center',
        },
      },
      {
        press: held ? dismiss : { ...hide, list: id, panel: '', fields: {} },
        longPress: { fields: { ...dismiss.fields, listMenu: id } },
      },
      emoji ? text(emoji, 15, c.text, { width: 19, textAlign: 'center' }) : listIcon(u, id, c.blue),
      text(label, 14, c.dark ? '#d2d2d2' : c.text, { fontWeight: '600', flex: 1 }),
      pinned.includes(id) && !smart[id] && icon('Pin', 13, c.muted),
      count > 0 && text(String(count), 13, c.muted),
    )
    return id === held ? box({ zIndex: 10, elevation: 10 }, item, menu(id)) : item
  }
  const listEntry = (l: List) => entry(l.id, l.name, l.icon || '🗂️')
  return el(
    'view',
    { className: 'flex-1 flex-row', slot: 'drawer' },
    {},
    el(
      'safe',
      {
        edges: ['top', 'bottom'],
        style: { width: `${drawerFraction * 100}%`, backgroundColor: c.card, paddingBottom: 4 },
      },
      {},
      row(
        { height: 89.5, paddingLeft: 21, paddingRight: 11 },
        press(
          'Profile',
          { ...hide, tab: 'settings', panel: 'settings/full/profile' },
          { flexDirection: 'row', flex: 1, alignItems: 'center', gap: 20 },
          box(
            {
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: c.dark ? '#454545' : c.line,
              overflow: 'hidden',
              alignItems: 'center',
              justifyContent: 'flex-end',
            },
            icon('UserRound', 30, c.muted, { fill: c.muted }),
          ),
          text(m.data.prefs.name, 16, c.text, { flex: 1, fontWeight: '700' }, { numberOfLines: 1 }),
        ),
        press('Search', { ...hide, panel: 'search' }, actionStyle, icon('Search', 20)),
        press('Reminders', { ...hide, panel: 'reminders' }, actionStyle, icon('Bell', 20)),
        press(
          'Settings',
          { ...hide, tab: 'settings' },
          actionStyle,
          icon('Hexagon', 20),
          box({ position: 'absolute' }, icon('Circle', 7)),
        ),
      ),
      scroll(
        topLists.map((id) => entry(id, smart[id])),
        inFolder().map(listEntry),
        folders.map((folder) => {
          const id = 'folder:' + folder
          const closed = m.collapsed.includes(id)
          const holding = inFolder(folder).some((l) => l.id === held)
          return box(
            holding ? { zIndex: 10, elevation: 10 } : {},
            press(
              'Folder ' + folder,
              { collapsed: closed ? m.collapsed.filter((x) => x !== id) : [...m.collapsed, id] },
              {
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 27,
                height: 49,
                gap: 16,
              },
              icon('Folder', 19, c.sub),
              text(folder, 15, c.text, { flex: 1, fontWeight: '600' }),
              icon(closed ? 'ChevronRight' : 'ChevronDown', 16, c.sub),
            ),
            !closed && box({ paddingLeft: 18 }, inFolder(folder).map(listEntry)),
          )
        }),
        m.data.filters?.map((f) => entry(f.id, f.name, '🔎')),
        show('tags', tags.length > 0) && tags.map((tag) => entry('#' + tag, tag)),
        bottomLists.map((id) => entry(id, smart[id])),
      ),
      row(
        { paddingHorizontal: 16, justifyContent: 'space-between' },
        press(
          'Add list or tag',
          { ...hide, panel: 'addList', fields: {} },
          { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10 },
          icon('SquarePlus', 20),
          text('Add', 15, c.text, { fontWeight: '600' }),
        ),
        press(
          'Customize lists',
          manageLists,
          { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
          icon('ListFilter', 22),
          box(
            { position: 'absolute', right: 12, bottom: 14, backgroundColor: c.card },
            icon('Settings', 10, c.text, { strokeWidth: 3 }),
          ),
        ),
      ),
    ),
    press('Close lists', hide, { flex: 1 }),
    confirming && confirm(confirming),
  )
}
function panels(u: UI, list: List | undefined): Node {
  const { m, c, el, row, box, icon, text, input, press, button, close, sheet } = u
  const sectionPanel = sectionPanels(u, list)
  if (sectionPanel) return sectionPanel
  const { fields: f, panel: p, data: d } = m
  const { prefs } = d
  const go = (panel: string): Patch => ({ panel, fields: {} })
  const pref = (name: string, value: unknown): Patch => ({
    ...close,
    save: { prefs: { ...prefs, [name]: value } },
  })
  const item = (img: string, label: string, patch: Patch, on?: boolean, action = label) =>
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: action,
        accessibilityState: on === undefined ? undefined : { selected: on },
        testID: action,
        style: {
          height: p === 'menu' ? 40 : 44,
          flexDirection: 'row',
          gap: 12,
          alignItems: 'center',
          paddingHorizontal: p === 'menu' ? 0 : 6,
        },
      },
      { press: patch },
      icon(img, 19),
      text(label, 16, c.text, { flex: 1 }),
      p === 'menu' && (label === 'View' || label === 'More') && icon('ChevronRight', 18, c.text),
      on && icon('Check', 18, c.blue),
    )
  const heading = (s: string) => text(s, 19, c.text, { fontWeight: 'bold', marginBottom: 15 })
  const updateList = (l: List): Patch => ({
    ...close,
    save: { lists: d.lists.map((x) => (x.id === l.id ? l : x)) },
  })
  const current = listView(d, m.list)
  const setView = (change: Partial<ListView>): Patch => ({
    ...close,
    save: { prefs: withListView(prefs, m.list, change) },
  })
  const task = d.tasks.find((t) => t.id === f.id)
  if (p === 'menu')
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
        'safe',
        { edges: ['top'], style: { flex: 1 } },
        {},
        box(
          { flex: 1 },
          press('Dismiss', close, { flex: 1 }),
          box(
            {
              position: 'absolute',
              right: 13,
              top: 4,
              width: Math.min(247, m.width - 26),
              borderRadius: 21,
              backgroundColor: c.dark ? '#242424' : c.card,
              paddingHorizontal: 20,
              paddingVertical: 9,
              borderWidth: 1,
              borderColor: c.line,
            },
            list && item('Pencil', 'Edit', { panel: 'editList', fields: { id: list.id } }),
            item('Columns3', 'View', go('view')),
            hasBackground(m.list) && item('PaintRoller', 'Background', go('background')),
            item(
              'List',
              prefs.details ? 'Hide Details' : 'Show Details',
              pref('details', !prefs.details),
            ),
            item(
              'SquareCheck',
              prefs.showCompleted ? 'Hide Completed' : 'Show Completed',
              pref('showCompleted', !prefs.showCompleted),
            ),
            item('Settings2', 'View Options', go('custom')),
            box({ height: 1, backgroundColor: c.line, marginVertical: 8 }),
            item('ArrowDownUp', 'Group & Sort', go('sort')),
            list && item('Layers', 'Manage Section', go('section')),
            m.list !== 'trash' && item('ListChecks', 'Select', go('select')),
            item('EllipsisVertical', 'More', go('more')),
          ),
        ),
      ),
    )
  if (p === 'sort')
    return sheet(
      close,
      heading('Group by'),
      groupingsFor(d, m.list).map((k) =>
        item('Layers', k, setView({ group: k }), current.group === k, 'Group by ' + k),
      ),
      heading('Sort by'),
      sortings.map((k) =>
        item('ArrowDownUp', k, setView({ sort: k }), current.sort === k, 'Sort by ' + k),
      ),
    )
  if (p === 'view')
    return sheet(
      close,
      heading('View'),
      item('List', 'List', setView({ view: 'list' }), current.view === 'list'),
      item('Columns3', 'Kanban', setView({ view: 'kanban' }), current.view === 'kanban'),
    )
  if (p === 'background')
    return sheet(
      close,
      heading('Background'),
      row(
        { gap: 14 },
        [c.bg, '#112032', '#261b26', '#152724', '#20212e'].map((bg, i) =>
          press('Background ' + i, setView({ background: i ? bg : null }), {
            width: 46,
            height: 46,
            borderRadius: 23,
            backgroundColor: bg,
            borderWidth: 1,
            borderColor: c.sub,
          }),
        ),
      ),
    )
  if (p === 'more')
    return sheet(
      close,
      item('Search', 'Search', go('search')),
      item('List', 'All', { ...close, list: 'all' }),
      item('Notebook', 'Notes', { ...close, list: 'notes' }),
      item('CircleCheck', 'Completed', { ...close, list: 'completed' }),
      item('Trash2', 'Trash', { ...close, list: 'trash' }),
    )
  if (p === 'custom')
    return sheet(
      close,
      heading('View Options'),
      item('Layers', 'Customize lists', manageLists),
      item('Clock', 'Show habits in Today', pref('showHabit', !prefs.showHabit), prefs.showHabit),
      item('Check', 'Show Completed', pref('showCompleted', !prefs.showCompleted), prefs.showCompleted),
      d.lists
        .filter((l) => l.archived)
        .map((l) => item('ArchiveRestore', 'Restore ' + l.name, updateList({ ...l, archived: false }))),
    )
  if (p === 'options' && task)
    return sheet(
      close,
      heading(task.title),
      item('Pencil', 'Edit', { ...close, editor: task, quick: false }),
      item('Pin', task.pinned ? 'Unpin' : 'Pin', {
        ...close,
        ...togglePin(d.tasks, task),
      }),
      !task.completed &&
        !task.deleted &&
        task.kind !== 'note' &&
        item('X', "Won't Do", {
          ...close,
          save: { tasks: toggleTask(d.tasks, task, m.now, true) },
          undo: { tasks: d.tasks, expires: m.now + 5000 },
        }),
      item('Copy', 'Duplicate', {
        ...close,
        save: {
          tasks: [
            {
              ...task,
              id: uid(d.tasks, 'copy-' + m.now),
              created: m.now,
              completed: null,
              skipped: undefined,
              snooze: undefined,
              successorOf: undefined,
            },
            ...d.tasks,
          ],
        },
      }),
      item('Trash2', 'Move to Trash', {
        ...close,
        ...trashTask(d.tasks, task, m.now),
      }),
    )
  if (p === 'restore' && task) {
    const archived = d.lists.find((l) => l.id === task.list && l.archived)
    return sheet(
      close,
      heading(task.title),
      archived &&
        text(
          archived.name + ' is archived. Restore the list in Customize lists to see this task again.',
          15,
          c.sub,
          { marginBottom: 12 },
        ),
      item('Undo2', 'Restore', {
        ...close,
        save: { tasks: arrange(d.tasks, [task.id], 'restore', m.now) },
      }),
      item('Trash2', 'Delete permanently', { panel: 'delete' }),
    )
  }
  if (p === 'delete' && task)
    return sheet(
      close,
      heading('Delete permanently?'),
      item('X', 'Cancel', close),
      item('Trash2', 'Delete', {
        ...close,
        save: { tasks: arrange(d.tasks, [task.id], 'purge', m.now) },
      }),
    )
  if (['search', 'suggest', 'reminders'].includes(p)) {
    const q = (f.q || '').toLowerCase()
    const hits = tasksInOpenLists(d).filter(
      (t) =>
        !t.deleted &&
        (p === 'search'
          ? [t.title, t.notes, ...t.tags].join(' ').toLowerCase().includes(q)
          : !t.completed && (p === 'suggest' ? !t.date : t.reminder !== null)),
    )
    return sheet(
      close,
      heading(p === 'search' ? 'Search' : p === 'suggest' ? 'Suggestions' : 'Reminders'),
      p === 'search' &&
        input(
          f.q || '',
          'Search tasks',
          (q) => ({ fieldsPatch: { q } }),
          { height: 44 },
          { autoFocus: true },
        ),
      el(
        'scroll',
        { style: { maxHeight: m.height * 0.54 }, keyboardShouldPersistTaps: 'handled' },
        {},
        hits.length
          ? hits.map((t) =>
              p === 'suggest'
                ? item('CalendarPlus', t.title, {
                    save: { tasks: d.tasks.map((x) => (x === t ? { ...x, date: day(m.now) } : x)) },
                  })
                : taskRow(u, t),
            )
          : text('No tasks', 16, c.sub),
      ),
    )
  }
  if (p === 'addList')
    return sheet(
      close,
      item('ListPlus', 'List', go('newList')),
      item('Tag', 'Tag', go('tag')),
      item('Filter', 'Filter', go('filter')),
    )
  if (p === 'filter' || (p === 'editList' && d.filters?.some((x) => x.id === f.id)))
    return filterEditor(u)
  if (p === 'editList' && f.id?.startsWith('#')) {
    const tag = f.id.slice(1)
    const value = (f.name ?? tag).replace(/^#/, '').trim()
    return sheet(
      close,
      heading('Edit Tag'),
      row(
        {},
        input(f.name ?? tag, 'Tag name', (name) => ({ fieldsPatch: { name } }), {
          height: 52,
          flex: 1,
        }),
        button(
          'Check',
          'Save tag',
          value ? { ...close, list: '#' + value, save: renameTag(d, tag, value) } : {},
          c.blue,
        ),
      ),
      item('Trash2', 'Remove tag', { ...close, list: 'inbox', save: renameTag(d, tag, '') }),
    )
  }
  const existing = p === 'editList' ? d.lists.find((l) => l.id === f.id) : undefined
  const name = f.name ?? existing?.name ?? ''
  const value = name.trim()
  const l: List = {
    id: existing?.id ?? uid(d.lists, 'list' + m.now),
    name: value,
    folder: (f.folder ?? existing?.folder ?? '').trim(),
    icon: f.icon ?? existing?.icon ?? '📋',
    sections: existing?.sections ?? [],
    color: f.color ?? existing?.color ?? c.blue,
  }
  // A View Type picked in Edit List or New List applies with the Save, and dismissing drops it.
  const staged = viewTypes.find((v) => v === f.viewType)
  const withViewType = (patch: Patch): Patch =>
    staged
      ? { ...patch, save: { ...patch.save, prefs: withListView(prefs, l.id, { view: staged }) } }
      : patch
  const save: Patch =
    p === 'section' && list
      ? updateList({ ...list, sections: [...new Set([...list.sections, value])] })
      : p === 'tag'
        ? { ...close, list: '#' + value, save: { tags: [...new Set([...d.tags, value])] } }
        : withViewType(
            existing ? updateList(l) : { ...close, list: l.id, save: { lists: [...d.lists, l] } },
          )
  if (p === 'editList' && !existing) return sheet(close, item('Settings', 'View Options', go('custom')))
  const inbox = existing?.id === 'inbox'
  const viewType = staged ?? listView(d, l.id).view
  return sheet(
    close,
    heading(
      p === 'section'
        ? 'Manage Section'
        : p === 'tag'
          ? 'New Tag'
          : existing
            ? 'Edit List'
            : 'New List',
    ),
    p === 'section' &&
      list?.sections.map((s) =>
        item('Minus', s, {
          ...updateList({ ...list, sections: list.sections.filter((k) => k !== s) }),
          save: {
            lists: d.lists.map((x) =>
              x === list ? { ...x, sections: x.sections.filter((k) => k !== s) } : x,
            ),
            tasks: d.tasks.map((t) =>
              t.list === list.id && t.section === s ? { ...t, section: '' } : t,
            ),
          },
        }),
      ),
    inbox && row({ justifyContent: 'flex-end' }, button('Check', 'Save', save, c.blue)),
    !inbox &&
      row(
        { gap: 12 },
        (p === 'newList' || existing) &&
          input(l.icon, 'Icon', (icon) => ({ fieldsPatch: { icon } }), { width: 44, fontSize: 23 }),
        input(
          name,
          'Name',
          (name) => ({ fieldsPatch: { name } }),
          { height: 52, flex: 1 },
          { autoFocus: true },
          { submit: value ? save : undefined },
        ),
        button('Check', 'Save', value ? save : {}, value ? c.blue : c.sub),
      ),
    (existing || p === 'newList') &&
      !inbox &&
      input(f.folder ?? existing?.folder ?? '', 'Folder', (folder) => ({ fieldsPatch: { folder } }), {
        height: 48,
      }),
    (existing || p === 'newList') &&
      row(
        { justifyContent: 'space-between', marginVertical: 6 },
        Object.entries({
          Blue: '#4772fa',
          Green: '#3fae7a',
          Red: '#f45b61',
          Violet: '#8a5cf5',
          Orange: '#f9b147',
          Teal: '#329dbb',
        }).map(([label, color]) =>
          press(
            'List color ' + label,
            { fieldsPatch: { color } },
            { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
            box(
              {
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: color,
                alignItems: 'center',
                justifyContent: 'center',
              },
              l.color === color && icon('Check', 18, 'white'),
            ),
          ),
        ),
      ),
    (existing || p === 'newList') &&
      box(
        { marginVertical: 6, gap: 8 },
        text('View Type', 16, c.text),
        row(
          { gap: 12 },
          viewTypes.map((v) => {
            const label = v === 'list' ? 'List' : 'Kanban'
            const on = viewType === v
            return press(
              'View type ' + label,
              { fieldsPatch: { viewType: v } },
              {
                flex: 1,
                height: 44,
                borderRadius: 12,
                borderWidth: 1.5,
                borderColor: on ? c.blue : c.line,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              },
              icon(v === 'list' ? 'List' : 'Columns3', 18, on ? c.blue : c.sub),
              text(label, 15, on ? c.blue : c.sub),
            )
          }),
        ),
      ),
    existing &&
      !inbox &&
      item('Archive', 'Archive list', {
        ...updateList({ ...existing, archived: true }),
        list: 'inbox',
      }),
  )
}
