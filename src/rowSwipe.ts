import type { Patch, Task } from './model'
import type { Child, Node, UI } from './ui'

export const swipeColors = {
  done: '#0cce9c',
  pin: '#ffb000',
  move: '#4772fa',
  delete: '#e03131',
  date: '#ff9316',
}

export function togglePin(tasks: Task[], task: Task): Patch {
  return { save: { tasks: tasks.map((t) => (t.id === task.id ? { ...t, pinned: !t.pinned } : t)) } }
}

/** A round, icon-only action behind a compact row, named for screen readers and tests. */
export function compactAction(
  u: UI,
  t: Task,
  label: string,
  iconName: string,
  color: string,
  patch: Patch | (() => Patch),
): Node {
  return u.el(
    'press',
    {
      accessibilityRole: 'button',
      accessibilityLabel: label + ' ' + (t.title || 'Untitled'),
      testID: 'Swipe ' + label + ' ' + (t.title || 'Untitled'),
      style: {
        flex: 1,
        height: 36,
        borderRadius: 18,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      },
      hitSlop: { top: 4, bottom: 4 },
    },
    { press: patch },
    u.icon(iconName, 16, 'white'),
  )
}

/** The actions one side of a row reveals; a full pull keeps only the `primary` one. */
export function swipeTray(
  u: UI,
  side: 'swipe-left' | 'swipe-right',
  primary: number,
  ...buttons: Child[]
): Node {
  return u.el(
    'view',
    {
      key: side,
      slot: side,
      primary,
      style: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
        gap: 4,
        backgroundColor: u.c.bg,
      },
    },
    {},
    ...buttons,
  )
}
