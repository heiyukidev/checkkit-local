import { toggleTask, type Day, type Patch, type Task } from './model'
import type { Child, Events, Node, UI } from './ui'
import { dayOfMonth, fmt, monthGrid, sameMonth, shiftMonth, type WeekStart } from './calendarDates'
import { moveFromRow, scheduleFromRow } from './editor'
import { trashTask } from './organize'
import { compactAction, swipeColors, swipeTray, togglePin } from './rowSwipe'
import {
  enterSelection,
  isSelected,
  selecting,
  sectionSelection,
  selectionCheck,
  toggleSelection,
} from './taskSelection'

/** A pressable with a long press, which `u.press` doesn't offer; `key` it when it sits in a list that changes. */
export function tap(u: UI, label: string, events: Events, style: object, ...kids: Child[]): Node {
  return u.el(
    'press',
    { accessibilityRole: 'button', accessibilityLabel: label, testID: label, style },
    events,
    kids,
  )
}
export function keyedTap(
  u: UI,
  key: string,
  label: string,
  events: Events,
  style: object,
  ...kids: Child[]
): Node {
  return u.el(
    'press',
    { key, accessibilityRole: 'button', accessibilityLabel: label, testID: label, style },
    events,
    kids,
  )
}
export const priorityColor = (u: UI, p: Task['priority']) =>
  [u.c.muted, u.c.blue, '#f9b147', u.c.red][p]
export const listColor = (u: UI, t: Task) =>
  u.m.data.lists.find((l) => l.id === t.list)?.color ?? u.c.blue
/** A see-through fill of a #rrggbb colour, for event blocks and chips. */
export const tint = (u: UI, color: string, alpha = '40') =>
  /^#[0-9a-f]{6}$/i.test(color) ? color + alpha : u.c.line
export const openTask = (t: Task): Patch => ({ editor: t, quick: false, panel: '', fields: {} })
export const newTask = (t: Task): Patch => ({ editor: t, quick: true, panel: '', fields: {} })
export const toggle = (u: UI, t: Task): Patch => ({
  save: { tasks: toggleTask(u.m.data.tasks, t, u.m.now) },
})

/** The task checkbox of the Tasks screen; a repeat that hasn't come yet gets a dashed one that can't be ticked. */
export function checkbox(u: UI, t: Task, size = 16, future = false): Node {
  const { c, box, icon } = u
  const done = !!t.completed
  const color = done ? c.muted : priorityColor(u, t.priority)
  if (t.kind === 'note') return icon('FileText', size, color)
  return box(
    {
      width: size,
      height: size,
      borderWidth: 1.35,
      borderRadius: size * 0.28,
      borderColor: color,
      borderStyle: future ? 'dashed' : 'solid',
      backgroundColor: done ? color : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    },
    done && icon(t.skipped ? 'X' : 'Check', size * 0.78, c.card, { strokeWidth: 3 }),
  )
}

export type RowOptions = {
  label?: string
  labelColor?: string
  future?: boolean
  move: Patch
  /** The row sits on a screen with selection mode, so a hold selects it instead of opening `move`. */
  selectable?: boolean
}
/**
 * A task row with the Tasks screen's geometry. A short pull reveals the compact actions: Done and Pin
 * on the right, Move, Delete and Date on the left; a full pull ticks or reschedules. Projected occurrences share the series ID. They never expose actions on the entire series.
 */
export function taskRow(u: UI, t: Task, o: RowOptions, key = t.id): Node {
  const { c, el, box, row, text, icon } = u
  const done = !!t.completed
  const check = o.future ? undefined : toggle(u, t)
  const name = t.title || 'Untitled'
  const schedule = scheduleFromRow(t)
  const { tasks } = u.m.data
  // A repeat that hasn't come yet shares its task's id, so it never selects or shows the selection circle.
  const picking = !!o.selectable && selecting(u.m)
  const actions = !picking && !o.future
  const pick = o.future ? undefined : toggleSelection(u.m, t.id)
  const hold = o.selectable && !o.future ? enterSelection(t.id) : o.move
  return el(
    'view',
    {
      key,
      className: 'flex-row items-center',
      style: { minHeight: 44, paddingLeft: 6, paddingRight: 16, opacity: done ? 0.53 : 1 },
      ...(actions && { swipeActions: true, swipeWidths: { left: 156, right: 108 } }),
    },
    actions ? { swipeRight: check, swipeLeft: schedule } : {},
    picking && pick
      ? tap(
          u,
          (isSelected(u.m, t.id) ? 'Deselect ' : 'Select ') + name,
          { press: pick },
          { width: 41, height: 44, alignItems: 'center', justifyContent: 'center' },
          selectionCheck(u, isSelected(u.m, t.id)),
        )
      : check
        ? tap(
            u,
            (done ? 'Reopen ' : 'Complete ') + name,
            { press: check },
            { width: 41, height: 44, alignItems: 'center', justifyContent: 'center' },
            checkbox(u, t),
          )
        : box(
            { width: 41, height: 44, alignItems: 'center', justifyContent: 'center' },
            checkbox(u, t, 18, true),
          ),
    el(
      'press',
      {
        testID: 'Open ' + name,
        accessibilityLabel: name,
        style: { flex: 1, minHeight: 44, justifyContent: 'center', paddingVertical: 6 },
      },
      picking
        ? pick
          ? { press: pick, longPress: pick }
          : {}
        : { press: openTask(t), longPress: hold },
      row(
        { gap: 6 },
        text(
          name,
          16,
          done ? c.muted : c.text,
          { flex: 1, textDecorationLine: done ? 'line-through' : 'none' },
          { numberOfLines: 1 },
        ),
        (o.label || t.reminder !== null || t.repeat !== 'none') &&
          box(
            { alignItems: 'flex-end', gap: 2 },
            !!o.label && text(o.label, 13, o.labelColor ?? c.blue),
            (t.reminder !== null || t.repeat !== 'none') &&
              row(
                { gap: 3 },
                t.repeat !== 'none' && icon('Repeat', 12, c.muted),
                t.reminder !== null && icon('AlarmClock', 12, c.muted),
              ),
          ),
      ),
    ),
    !picking &&
      check &&
      swipeTray(
        u,
        'swipe-right',
        0,
        compactAction(
          u,
          t,
          done ? 'Reopen' : 'Done',
          done ? 'RotateCw' : 'Check',
          done ? swipeColors.pin : swipeColors.done,
          check,
        ),
        compactAction(
          u,
          t,
          t.pinned ? 'Unpin' : 'Pin',
          t.pinned ? 'PinOff' : 'ArrowUpToLine',
          swipeColors.pin,
          () => togglePin(tasks, t),
        ),
      ),
    actions &&
      swipeTray(
        u,
        'swipe-left',
        2,
        compactAction(u, t, 'Move', 'FolderInput', swipeColors.move, moveFromRow(t)),
        compactAction(u, t, 'Delete', 'Trash2', swipeColors.delete, () => trashTask(tasks, t, u.m.now)),
        compactAction(u, t, 'Date', 'CalendarDays', swipeColors.date, schedule),
      ),
  )
}
/** A day's card, as the Tasks screen groups a section. */
export function card(u: UI, key: string, title: string, rows: Child[], ids: string[] = []): Node {
  const { c, el, row, text } = u
  const caption = text(title, 16, c.text, { fontWeight: '600', flex: 1 }, { numberOfLines: 1 })
  const { all, patch } = sectionSelection(u.m, ids)
  return el(
    'view',
    { key, style: { backgroundColor: c.card, borderRadius: 15, marginTop: 6, paddingBottom: 3 } },
    {},
    selecting(u.m) && ids.length
      ? u.press(
          (all ? 'Deselect day ' : 'Select day ') + key,
          patch,
          { height: 41, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
          selectionCheck(u, all),
          caption,
        )
      : row({ height: 41, paddingHorizontal: 18 }, caption),
    rows,
  )
}
export function empty(u: UI, iconName: string, title: string, hint = ''): Node {
  const { c, box, text, icon } = u
  return box(
    {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingHorizontal: 40,
      paddingBottom: 60,
    },
    icon(iconName, 56, c.muted),
    text(title, 17, c.sub),
    !!hint && text(hint, 14, c.muted, { textAlign: 'center' }),
  )
}
export function item(
  u: UI,
  iconName: string,
  label: string,
  patch: Patch,
  on = false,
  color = u.c.text,
): Node {
  const { c, text, icon } = u
  return tap(
    u,
    label,
    { press: patch },
    { height: 46, flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 6 },
    icon(iconName, 19, color),
    text(label, 16, color, { flex: 1 }, { numberOfLines: 1 }),
    on && icon('Check', 18, c.blue),
  )
}
export const heading = (u: UI, s: string) =>
  u.text(s, 19, u.c.text, { fontWeight: '700', marginBottom: 12 }, { numberOfLines: 2 })

export type PickerOptions = {
  month: Day
  selected: Day | null
  today: Day
  weekStart: WeekStart
  label: string
  pick: (d: Day) => Patch
  nav: (month: Day) => Patch
}
/** A month of days to pick one from, six rows high, swiped or stepped by month. */
export function monthPicker(u: UI, o: PickerOptions): Node {
  const { c, el, box, row, text, button } = u
  const weeks = monthGrid(o.month, o.weekStart, 6)
  return el(
    'view',
    { style: { marginBottom: 6 } },
    { swipeLeft: o.nav(shiftMonth(o.month, 1)), swipeRight: o.nav(shiftMonth(o.month, -1)) },
    row(
      { height: 44 },
      text(fmt(o.month, 'MMMM yyyy'), 16, c.text, { fontWeight: '600', flex: 1, paddingLeft: 6 }),
      button('ChevronLeft', 'Previous month', o.nav(shiftMonth(o.month, -1)), c.sub, 20),
      button('ChevronRight', 'Next month', o.nav(shiftMonth(o.month, 1)), c.sub, 20),
    ),
    row(
      { height: 24 },
      weeks[0].map((d) => box({ flex: 1, alignItems: 'center' }, text(fmt(d, 'EEEEEE'), 12, c.muted))),
    ),
    weeks.map((w) =>
      row(
        { height: 38 },
        w.map((d) => {
          const on = d === o.selected
          return tap(
            u,
            o.label + ' ' + fmt(d, 'MMM d, yyyy'),
            { press: o.pick(d) },
            { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center' },
            box(
              {
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? c.blue : 'transparent',
              },
              text(
                String(dayOfMonth(d)),
                15,
                on ? 'white' : d === o.today ? c.blue : sameMonth(d, o.month) ? c.text : c.muted,
              ),
            ),
          )
        }),
      ),
    ),
  )
}
