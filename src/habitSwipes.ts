import { day, type Day, type Habit, type Patch } from './model'
import { amount, goalOf, habitSkipped, replaceHabit, setLog, setSkip } from './habits-logic'
import type { Node, UI } from './ui'
import { swipeColors, swipeTray } from './rowSwipe'

/**
 * Where a habit row lives. The Habit tab shows icon pills; Today and Calendar show labeled pills.
 * Those two open the log sheet on the Habit tab, since the sheet only renders there.
 */
export type HabitSwipeVariant = 'habit' | 'today' | 'calendar'

/** Rail widths in points; the native row clamps them to the row width. */
export const habitSwipeWidths: Record<HabitSwipeVariant, { left: number; right: number }> = {
  habit: { left: 109, right: 60 },
  today: { left: 156, right: 60 },
  calendar: { left: 156, right: 60 },
}
const green = swipeColors.done
const blue = swipeColors.move

/** Opens the log sheet for `d`, from the Habit tab home or one of its full pages. */
export const logOpen = (h: Habit, d: Day, home: string): Patch => ({
  panel: (home || 'habits') + '/log/' + h.id + '/' + d,
  fieldsPatch: { amount: String(amount(h, d)), note: h.notes?.[d] ?? '' },
})

export type HabitSwipeActions = {
  done: Patch
  record: Patch
  skip: Patch
  finished: boolean
  skipped: boolean
}
/**
 * What the swipe actions on `h` for `d` do. Done fills the goal (or undoes a finished day, like the
 * check-in tap), Record opens the log sheet, and Skip marks the day skipped or takes the skip back.
 * Nothing commits on a future day. Skip leaves logs alone and refuses a day with progress.
 */
export function habitSwipeActions(
  habits: Habit[],
  h: Habit,
  d: Day,
  today: Day,
  variant: HabitSwipeVariant,
): HabitSwipeActions {
  const g = goalOf(h),
    finished = amount(h, d) >= g,
    skipped = habitSkipped(h, d)
  const away: Patch = variant === 'habit' ? {} : { tab: 'habits' }
  const save = (next: Habit): Patch => ({ save: { habits: replaceHabit(habits, next) } })
  if (d > today) {
    const error = "You can't check in on a day that hasn't come yet."
    return { done: { error }, record: { error }, skip: { error }, finished, skipped }
  }
  return {
    done: finished
      ? save(setLog(h, d, 0))
      : h.logPrompt
        ? { ...away, ...logOpen(setLog(h, d, g), d, ''), fields: {} }
        : save(setLog(h, d, g)),
    record: { ...away, ...logOpen(h, d, ''), fields: {} },
    skip: skipped
      ? save(setSkip(h, d, false))
      : amount(h, d) > 0
        ? { error: 'Undo the check-in before skipping this day.' }
        : save(setSkip(h, d, true)),
    finished,
    skipped,
  }
}

/**
 * Wraps a habit row in the shared swipe container: a right pull reveals Done, a left pull reveals
 * Record and Skip. A full pull runs the first action of its side. Archived habits and days outside
 * the habit's start and end keep the plain row. Pass the row with its own key; the wrapper takes
 * `h.id` as its key. A skipped day is not due, so a list filtered by habitDue drops it; add
 * `|| habitSkipped(h, date)` to the filter to keep the row and its Unskip action.
 */
export function habitSwipeRow(u: UI, h: Habit, date: Day, row: Node, variant: HabitSwipeVariant): Node {
  const { m, el, icon, text } = u
  if (h.archived || date < h.start || (h.end !== undefined && date > h.end)) return row
  const a = habitSwipeActions(m.data.habits, h, date, day(m.now), variant)
  const labeled = variant !== 'habit'
  const pill = (label: string, name: string, color: string, patch: Patch, shown = labeled) =>
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: label + ' ' + h.name,
        testID: 'Swipe ' + label + ' ' + h.name,
        style: {
          ...(shown
            ? { flex: 1, height: 40, borderRadius: 20 }
            : { width: 44, height: 44, borderRadius: 22 }),
          backgroundColor: color,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
        },
      },
      { press: patch },
      icon(name, shown ? 16 : 20, 'white', { strokeWidth: 2.5 }),
      shown &&
        text(label, 12, 'white', { flexShrink: 1 }, { numberOfLines: 1, adjustsFontSizeToFit: true }),
    )
  return el(
    'view',
    { key: 'habit-' + h.id, swipeActions: true, swipeWidths: habitSwipeWidths[variant] },
    { swipeRight: a.done, swipeLeft: a.record },
    row,
    swipeTray(
      u,
      'swipe-right',
      0,
      pill(a.finished ? 'Undo' : 'Done', a.finished ? 'Undo2' : 'Check', green, a.done, false),
    ),
    swipeTray(
      u,
      'swipe-left',
      0,
      pill('Record', 'Plus', green, a.record),
      pill(a.skipped ? 'Unskip' : 'Skip', a.skipped ? 'Undo2' : 'X', blue, a.skip),
    ),
  )
}
