import type { Day, Habit, Patch } from './model'
import type { Child, Node, UI } from './ui'
import { amount, goalOf } from './habits-logic'
import { habitArtFor } from './habits-art'

/** What the progress page's controls do; the habit page owns routing and the check-in rules. */
export type ProgressActions = { back: Patch; more: Patch; check: Patch; history: Patch }

// Keep small labels legible on pale habit colors.
function progressInk(color: string) {
  const rgb = color.slice(1).match(/../g)
  if (rgb?.length !== 3) return 'white'
  const [r, g, b] = rgb.map((hex) => {
    const n = parseInt(hex, 16) / 255
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#101010' : 'white'
}
const wash = '#00000017'

/**
 * A habit's progress front, shown first when a habit opens: the habit's own colour, its glyph,
 * title and quote, a check-in pill for the open day and the day's count. Tapping the bottom arrow
 * or swiping up from it opens the habit's history; nothing here changes the day or the month.
 */
export function progressPage(u: UI, h: Habit, d: Day, a: ProgressActions, ...overlays: Child[]): Node {
  const { el, box, row, text, icon, button, press } = u
  const v = amount(h, d),
    g = goalOf(h),
    done = v >= g
  const ink = progressInk(h.color)
  const art = habitArtFor(h.icon)
  const glyph = art
    ? icon('HabitArt', 220, ink, { art })
    : text(h.icon, /^[\p{L}\p{N}]$/u.test(h.icon) ? 150 : 132, ink, { textAlign: 'center' })
  return box(
    { flex: 1, backgroundColor: h.color },
    row(
      { height: 56, paddingLeft: 4, paddingRight: 4, justifyContent: 'space-between' },
      button('ArrowLeft', 'Back', a.back, ink, 27),
      button('EllipsisVertical', 'Habit actions', a.more, ink),
    ),
    box({ flex: 1, alignItems: 'center', justifyContent: 'center' }, glyph),
    text(
      h.name,
      34,
      ink,
      { fontWeight: '700', textAlign: 'center', marginHorizontal: 24 },
      { numberOfLines: 2, accessibilityRole: 'header' },
    ),
    !!h.quote &&
      text(
        h.quote,
        17,
        ink,
        { textAlign: 'center', opacity: 0.85, marginTop: 10, marginHorizontal: 32 },
        {
          numberOfLines: 2,
        },
      ),
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: (done ? 'Undo ' : 'Check in ') + h.name,
        accessibilityState: { checked: done },
        testID: (done ? 'Undo ' : 'Check in ') + h.name,
        style: {
          alignSelf: 'center',
          width: 236,
          height: 72,
          borderRadius: 36,
          marginTop: 28,
          padding: 2,
          backgroundColor: done ? '#ffffff59' : wash,
          justifyContent: 'center',
        },
      },
      // Sliding the knob right checks in, like the pill it draws; a tap does the same either way.
      { press: a.check, ...(!done && { swipeRight: a.check }) },
      box(
        {
          width: 68,
          height: 68,
          borderRadius: 34,
          backgroundColor: ink,
          alignSelf: done ? 'flex-end' : 'flex-start',
          alignItems: 'center',
          justifyContent: 'center',
          elevation: 3,
        },
        icon('Check', 34, h.color, { strokeWidth: 2.5 }),
      ),
    ),
    box(
      {
        alignSelf: 'center',
        width: 150,
        height: 6,
        borderRadius: 3,
        marginTop: 26,
        backgroundColor: wash,
        overflow: 'hidden',
      },
      box({ width: `${Math.min(100, (v / g) * 100)}%`, height: 6, backgroundColor: ink }),
    ),
    text(`${v} / ${g} ${h.unit}`, 16, ink, { textAlign: 'center', marginTop: 10 }),
    el(
      'view',
      {
        testID: 'Habit history handle',
        style: { height: 104, alignItems: 'center', justifyContent: 'center' },
      },
      { swipeUp: a.history },
      press(
        'Open history',
        a.history,
        { width: 56, height: 48, alignItems: 'center', justifyContent: 'center' },
        box({ transform: [{ rotate: '180deg' }] }, icon('ChevronDown', 34, ink)),
      ),
    ),
    overlays,
  )
}
