import { day, type Countdown, type Patch } from './model'
import type { Node, UI } from './ui'
import { countdownDate, daysLeft, fmt } from './calendarDates'
import { empty, heading, keyedTap, monthPicker, tap } from './calendarParts'

export const countdownIcons = ['🎉', '🎂', '✈️', '💍', '🎓', '🏖️', '❤️', '⭐']
export const countdownColors = ['#4772fa', '#f45b61', '#f9b147', '#35b77f', '#9b6cf2', '#3cc0d6']
const edit = (id?: string): Patch => ({ panel: 'countdown/edit', fields: id ? { id } : {} })

function remaining(left: number) {
  if (left === 0) return { count: 'Today', unit: '' }
  return {
    count: String(Math.abs(left)),
    unit: left > 0 ? (left === 1 ? 'day left' : 'days left') : left === -1 ? 'day ago' : 'days ago',
  }
}
function cardOf(u: UI, cd: Countdown, today: string): Node {
  const { c, box, text } = u
  const left = daysLeft(cd, today)
  const { count, unit } = remaining(left)
  const color = cd.color || c.blue
  return keyedTap(
    u,
    cd.id,
    'Edit ' + cd.name,
    { press: edit(cd.id), longPress: edit(cd.id) },
    {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      backgroundColor: c.card,
      borderRadius: 15,
      marginTop: 10,
      paddingHorizontal: 16,
      paddingVertical: 14,
      opacity: left < 0 ? 0.6 : 1,
    },
    box(
      {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      },
      text(cd.icon || '⏳', 22),
    ),
    box(
      { flex: 1, gap: 3 },
      text(cd.name, 17, c.text, { fontWeight: '600' }, { numberOfLines: 1 }),
      text(
        fmt(countdownDate(cd, today), 'EEE, MMM d, yyyy') + (cd.yearly ? ' · Every year' : ''),
        13,
        c.sub,
        {},
        { numberOfLines: 1 },
      ),
    ),
    box(
      { alignItems: 'flex-end' },
      text(count, count === 'Today' ? 20 : 28, color, { fontWeight: '700' }),
      !!unit && text(unit, 12, c.muted),
    ),
  )
}
function editor(u: UI, today: string): Node {
  const { m, c, el, box, row, text, icon, input, sheet, close } = u
  const f = m.fields
  const all = m.data.countdowns
  const cd = all.find((x) => x.id === f.id)
  const name = f.name ?? cd?.name ?? ''
  const date = f.date ?? cd?.date ?? today
  const yearly = (f.yearly ?? (cd?.yearly ? '1' : '')) === '1'
  const glyphName = f.icon ?? cd?.icon ?? countdownIcons[0]
  const color = f.color ?? cd?.color ?? countdownColors[0]
  let id = cd?.id ?? 'countdown-' + m.now
  for (let n = 1; !cd && all.some((x) => x.id === id); n++) id = 'countdown-' + m.now + '-' + n
  const next: Countdown = { id, name: name.trim(), date, icon: glyphName, color, yearly }
  const save: Patch = next.name
    ? {
        ...close,
        save: { countdowns: cd ? all.map((x) => (x.id === cd.id ? next : x)) : [...all, next] },
      }
    : {}
  return sheet(
    close,
    heading(u, cd ? 'Edit Countdown' : 'New Countdown'),
    input(
      name,
      'Countdown name',
      (value) => ({ fieldsPatch: { name: value } }),
      { height: 48, fontSize: 17, borderBottomWidth: 1, borderColor: c.line, marginBottom: 12 },
      { autoFocus: !cd, returnKeyType: 'done' },
      { submit: save },
    ),
    el(
      'scroll',
      { style: { maxHeight: m.height * 0.55 }, keyboardShouldPersistTaps: 'handled' },
      {},
      row(
        { gap: 6, marginBottom: 10 },
        countdownIcons.map((g) =>
          tap(
            u,
            'Icon ' + g,
            { press: { fieldsPatch: { icon: g } } },
            {
              width: 38,
              height: 38,
              borderRadius: 19,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: g === glyphName ? c.line : 'transparent',
            },
            text(g, 20),
          ),
        ),
      ),
      row(
        { gap: 12, marginBottom: 10, paddingLeft: 4 },
        countdownColors.map((k) =>
          tap(
            u,
            'Color ' + k,
            { press: { fieldsPatch: { color: k } } },
            {
              width: 30,
              height: 30,
              borderRadius: 15,
              backgroundColor: k,
              alignItems: 'center',
              justifyContent: 'center',
            },
            k === color && icon('Check', 16, 'white', { strokeWidth: 3 }),
          ),
        ),
      ),
      monthPicker(u, {
        month: f.month ?? date,
        selected: date,
        today,
        weekStart: m.data.prefs.weekStart,
        label: 'Count down to',
        pick: (d) => ({ fieldsPatch: { date: d } }),
        nav: (month) => ({ fieldsPatch: { month } }),
      }),
      tap(
        u,
        'Repeat every year',
        { press: { fieldsPatch: { yearly: yearly ? '' : '1' } } },
        { flexDirection: 'row', alignItems: 'center', gap: 12, height: 46, paddingHorizontal: 6 },
        icon('Repeat', 19, c.text),
        text('Repeat every year', 16, c.text, { flex: 1 }),
        box(
          {
            width: 44,
            height: 26,
            borderRadius: 13,
            padding: 3,
            backgroundColor: yearly ? c.blue : c.line,
            alignItems: yearly ? 'flex-end' : 'flex-start',
          },
          box({ width: 20, height: 20, borderRadius: 10, backgroundColor: 'white' }),
        ),
      ),
    ),
    row(
      { gap: 10, marginTop: 10 },
      cd &&
        tap(
          u,
          'Delete countdown',
          { press: { ...close, save: { countdowns: all.filter((x) => x.id !== cd.id) } } },
          {
            height: 46,
            paddingHorizontal: 16,
            borderRadius: 23,
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: c.red,
          },
          text('Delete', 16, c.red),
        ),
      tap(
        u,
        'Save countdown',
        { press: save },
        {
          flex: 1,
          height: 46,
          borderRadius: 23,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: next.name ? c.blue : c.line,
        },
        text('Save', 16, next.name ? 'white' : c.muted, { fontWeight: '600' }),
      ),
    ),
  )
}
/** Countdowns to the days that matter, soonest first; past one-off days sink to the end. */
export function countdown(u: UI): Node {
  const { m, c, el, row, text, fab } = u
  const today = day(m.now)
  const all = [...m.data.countdowns].sort((a, b) => {
    const x = daysLeft(a, today),
      y = daysLeft(b, today)
    return Number(x < 0) - Number(y < 0) || (x < 0 ? y - x : x - y)
  })
  return el(
    'view',
    { className: 'flex-1', style: { backgroundColor: c.bg } },
    {},
    row(
      { height: 59, paddingLeft: 18, paddingRight: 18 },
      text('Countdown', 21, c.text, { fontWeight: '700', flex: 1 }),
    ),
    all.length
      ? el(
          'scroll',
          {
            style: { flex: 1 },
            showsVerticalScrollIndicator: false,
            contentContainerStyle: { paddingHorizontal: 11, paddingBottom: 100 },
          },
          {},
          all.map((cd) => cardOf(u, cd, today)),
        )
      : empty(u, 'Hourglass', 'No countdowns', 'Tap + to count down to a special day.'),
    fab('Add countdown', edit()),
    !m.editor && m.panel === 'countdown/edit' && editor(u, today),
  )
}
