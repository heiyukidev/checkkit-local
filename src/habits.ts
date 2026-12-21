import { addMonths, format, parseISO, subMonths } from 'date-fns'
import { day, type Day, type Habit, type Patch } from './model'
import type { TextStyle, ViewStyle } from 'react-native'
import type { UI, Node, Child } from './ui'
import {
  amount,
  checkIn,
  formatTime,
  frequencyLabel,
  goalLabel,
  goalOf,
  habitDone,
  habitSkipped,
  habitDue,
  habitForm,
  habitFromForm,
  habitSections,
  isDay,
  monthCells,
  monthStats,
  newHabitId,
  parseDays,
  parseTime,
  replaceHabit,
  sectionOf,
  setLog,
  setNote,
  shift,
  streaks,
  totalDays,
  weekOf,
  weekdayOrder,
  type HabitSeed,
} from './habits-logic'
import {
  blankHabit,
  categories,
  habitIcons,
  habitUnits,
  letterColor,
  namePlaceholder,
  quotes,
  templates,
  type Category,
} from './habits-templates'
import { habitArtFor } from './habits-art'
import { habitSwipeActions, habitSwipeRow, logOpen } from './habitSwipes'
import { progressPage } from './habitProgress'
export { habitDue, habitDone, checkIn } from './habits-logic'

/** Opens a habit's full-screen detail from anywhere, such as the Today list. */
export const habitDetail = (h: Habit): Patch => ({
  tab: 'habits',
  panel: 'habits/full/detail/' + h.id,
  fields: {},
})

type Page = 'main' | 'gallery' | 'edit' | 'detail' | 'stats' | 'records' | 'manage'
const pages: Page[] = ['gallery', 'edit', 'detail', 'stats', 'records', 'manage']
/**
 * Where the Habit tab is, read from Model.panel. Pages are 'habits/full/<page>' (detail adds '/<id>'),
 * a sheet over a page adds '/<sheet>', and a log sheet adds '/log/<id>/<date>' to the page it covers.
 */
export type HabitRoute = {
  page: Page
  home: string
  id: string
  sheet: string
  log: { id: string; date: Day } | null
}
export function habitRoute(panel: string): HabitRoute {
  const [base = '', log] = panel.split('/log/')
  const [logId = '', logDate = ''] = (log ?? '').split('/')
  const p = base.split('/')
  const page =
    p[0] === 'habits' && p[1] === 'full' && pages.includes(p[2] as Page) ? (p[2] as Page) : 'main'
  const id = page === 'detail' ? (p[3] ?? '') : ''
  const home =
    page === 'main' ? '' : page === 'detail' ? 'habits/full/detail/' + id : 'habits/full/' + page
  const sheet =
    page === 'main'
      ? p[0] === 'habits' && p[1] === 'menu'
        ? 'menu'
        : ''
      : (p[page === 'detail' ? 4 : 3] ?? '')
  return { page, home, id, sheet, log: logId && isDay(logDate) ? { id: logId, date: logDate } : null }
}

const custom: HabitSeed = blankHabit
const tone = ({ c }: UI) => ({
  week: c.dark ? '#5c5c5c' : '#b0b0b0',
  plus: c.dark ? '#4c4f53' : '#c4c4c4',
  chip: c.blue + '26',
  faint: c.dark ? '#2a2a2a' : '#eeeeee',
  fill: c.dark ? '#323232' : '#f0f0f0',
})
const dayLabel = (d: Day, today: Day) =>
  d === today
    ? 'Today'
    : d === shift(today, -1)
      ? 'Yesterday'
      : d === shift(today, 1)
        ? 'Tomorrow'
        : format(parseISO(d), 'EEE, MMM d, yyyy')
const openEditor = (u: UI, seed: HabitSeed, back: string): Patch => ({
  panel: 'habits/full/edit',
  fields: habitForm(seed, day(u.m.now), back),
})

export function habitIcon(u: UI, h: Pick<Habit, 'icon' | 'color'>, size: number, done = false): Node {
  const { c, box, text, icon } = u
  const art = habitArtFor(h.icon)
  return box(
    {
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: h.color,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Known emoji get Checkkit's flat art; a letter icon is drawn white on its blue circle, any other emoji as text.
    art
      ? icon('HabitArt', Math.round(size * 0.84), c.text, { art })
      : /^[\p{L}\p{N}]$/u.test(h.icon)
        ? text(h.icon, Math.round(size * 0.58), 'white')
        : text(h.icon, Math.round(size * 0.55), c.text),
    done &&
      box(
        {
          position: 'absolute',
          right: -2,
          bottom: -2,
          width: 17,
          height: 17,
          borderRadius: 9,
          borderWidth: 1.5,
          borderColor: c.card,
          backgroundColor: c.blue,
          alignItems: 'center',
          justifyContent: 'center',
        },
        icon('Check', 10, 'white', { strokeWidth: 3.5 }),
      ),
  )
}
function header(u: UI, title: string, back: Patch, ...right: Child[]): Node {
  const { c, row, text, button } = u
  return row(
    { height: 56, paddingLeft: 4, paddingRight: 4 },
    button('ArrowLeft', 'Back', back, c.text, 27),
    text(
      title,
      20,
      c.text,
      { fontWeight: '700', flex: 1, marginLeft: title === 'Gallery' ? 8 : 5 },
      { numberOfLines: 1 },
    ),
    right,
  )
}
const page = (u: UI, ...kids: Child[]) => u.box({ flex: 1, backgroundColor: u.c.bg }, kids)
const card = (u: UI, style: Record<string, unknown>, ...kids: Child[]) =>
  u.box({ marginHorizontal: 10.66, borderRadius: 15, backgroundColor: u.c.card, ...style }, kids)
const sheetTitle = (u: UI, s: string) =>
  u.text(s, 18, u.c.text, { fontWeight: '700', marginBottom: 12 }, { numberOfLines: 1 })
function menuRow(
  u: UI,
  name: string,
  label: string,
  patch: Patch,
  detail = '',
  color = u.c.text,
): Node {
  return u.press(
    label,
    patch,
    { height: 52, flexDirection: 'row', alignItems: 'center', gap: 14 },
    u.icon(name, 21, color),
    u.text(label, 16, color, { flex: 1 }),
    !!detail && u.text(detail, 15, u.c.muted),
  )
}
function option(u: UI, label: string, on: boolean, patch: Patch): Node {
  return u.press(
    label,
    patch,
    { height: 50, flexDirection: 'row', alignItems: 'center' },
    u.text(label, 16, on ? u.c.blue : u.c.text, { flex: 1 }),
    on && u.icon('Check', 20, u.c.blue),
  )
}
function chip(u: UI, label: string, on: boolean, patch: Patch, id = label): Node {
  return u.press(
    id,
    patch,
    {
      height: 32,
      borderRadius: 16,
      paddingHorizontal: 12,
      justifyContent: 'center',
      backgroundColor: on ? tone(u).chip : tone(u).faint,
    },
    u.text(label, 14, on ? u.c.blue : u.c.sub),
  )
}
function segment(u: UI, label: string, on: boolean, patch: Patch): Node {
  return u.press(
    label,
    patch,
    {
      flex: 1,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: on ? tone(u).chip : tone(u).faint,
    },
    u.text(label, 15, on ? u.c.blue : u.c.sub),
  )
}
const field = (u: UI, ...kids: Child[]) =>
  u.box(
    {
      minHeight: 46,
      borderRadius: 12,
      backgroundColor: tone(u).faint,
      paddingHorizontal: 14,
      justifyContent: 'center',
      flex: 1,
    },
    kids,
  )
const primary = (
  u: UI,
  label: string,
  text: string,
  patch: Patch,
  style: Record<string, unknown> = {},
) =>
  u.press(
    label,
    patch,
    {
      height: 46,
      borderRadius: 14,
      backgroundColor: u.c.blue,
      alignItems: 'center',
      justifyContent: 'center',
      ...style,
    },
    u.text(text, 16, 'white'),
  )
function tile(u: UI, label: string, value: string, unit: string, foot = ''): Node {
  const { c, box, row, text } = u
  return box(
    { flex: 1, backgroundColor: c.card, borderRadius: 15, padding: 14 },
    text(label, 13, c.sub, {}, { numberOfLines: 1 }),
    row(
      { marginTop: 8, alignItems: 'flex-end' },
      text(value, 24, c.text, { fontWeight: '700' }),
      !!unit && text(' ' + unit, 13, c.sub, { marginBottom: 4 }),
    ),
    !!foot && text(foot, 12, c.muted, { marginTop: 2 }),
  )
}
function weekdayRow(u: UI, weekStart: number): Node {
  return u.row(
    { height: 26 },
    weekdayOrder(weekStart).map((i) =>
      u.box(
        { flex: 1, alignItems: 'center' },
        u.text(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]!, 13, tone(u).week),
      ),
    ),
  )
}
function monthGrid(u: UI, month: string, weekStart: number, cell: (d: Day) => Node): Node[] {
  const cells = monthCells(month, weekStart),
    rows: Node[] = []
  for (let i = 0; i < cells.length; i += 7)
    rows.push(
      u.row(
        { height: 42 },
        cells
          .slice(i, i + 7)
          .map((d) => u.box({ flex: 1, alignItems: 'center', justifyContent: 'center' }, d && cell(d))),
      ),
    )
  return rows
}
function monthHeader(u: UI, month: string): Node {
  const first = parseISO(month + '-01')
  return u.row(
    { height: 44 },
    u.button(
      'ChevronLeft',
      'Previous month',
      { fieldsPatch: { month: format(subMonths(first, 1), 'yyyy-MM') } },
      u.c.text,
      20,
    ),
    u.text(format(first, 'MMMM yyyy'), 16, u.c.text, {
      flex: 1,
      textAlign: 'center',
      fontWeight: '700',
    }),
    u.button(
      'ChevronRight',
      'Next month',
      { fieldsPatch: { month: format(addMonths(first, 1), 'yyyy-MM') } },
      u.c.text,
      20,
    ),
  )
}

function weekStrip(u: UI, today: Day): Node {
  const { m, c, el, row, box, text, press } = u
  const week = weekOf(m.date, m.data.prefs.weekStart)
  return el(
    'view',
    {},
    { swipeLeft: { date: shift(m.date, 7) }, swipeRight: { date: shift(m.date, -7) } },
    weekdayRow(u, m.data.prefs.weekStart),
    row(
      { height: 44 },
      week.map((d) => {
        const on = d === m.date
        return press(
          'Select ' + format(parseISO(d), 'EEEE, MMMM d'),
          { date: d },
          { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
          box(
            {
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? c.blue : 'transparent',
            },
            text(String(parseISO(d).getDate()), 16, on ? 'white' : d === today ? c.blue : c.text),
          ),
        )
      }),
    ),
  )
}
function habitRow(u: UI, h: Habit, today: Day): Node {
  const { m, c, el, box, row, text, icon, press } = u
  const d = m.date,
    v = amount(h, d),
    g = goalOf(h),
    done = v >= g
  const check: Patch =
    d > today
      ? { error: "You can't check in on a day that hasn't come yet." }
      : h.logPrompt && !done
        ? logOpen(checkIn(h, d), d, '')
        : { save: { habits: replaceHabit(m.data.habits, checkIn(h, d)) } }
  const sub = habitSkipped(h, d)
    ? row({}, icon('X', 13, c.muted), text('Skipped', 12, c.sub, { marginLeft: 3 }))
    : g > 1
      ? row(
          {},
          icon('ChartPie', 13, c.muted),
          text(`${v} / ${g} ${h.unit}`, 12, c.sub, { marginLeft: 3 }),
        )
      : h.reminder
        ? row(
            {},
            icon('Bell', 13, c.muted),
            text(formatTime(h.reminder, m.data.prefs.time24), 14, c.sub, { marginLeft: 3 }),
          )
        : null
  const line = el(
    'view',
    {
      key: h.id,
      className: 'flex-row items-center',
      style: { height: 71, paddingTop: 3, paddingLeft: 16, paddingRight: 16 },
    },
    {},
    press(
      (done ? 'Undo ' : 'Check in ') + h.name,
      check,
      { width: 36, height: 36 },
      habitIcon(u, h, 36, done),
    ),
    el(
      'press',
      {
        accessibilityRole: 'button',
        accessibilityLabel: h.name,
        testID: 'Open ' + h.name,
        style: {
          flex: 1,
          alignSelf: 'stretch',
          flexDirection: 'row',
          alignItems: 'center',
          marginLeft: 10,
        },
      },
      { press: habitDetail(h), longPress: { ...logOpen(h, d, ''), fields: {} } },
      box({ flex: 1 }, text(h.name, 16, c.text, {}, { numberOfLines: 1 }), sub),
      box(
        { alignItems: 'flex-end', marginLeft: 8 },
        text(String(totalDays(h)), 17, c.text),
        text('Total Days', 12, c.muted),
      ),
    ),
  )
  return habitSwipeRow(u, h, d, line, 'habit')
}
function sectionCard(u: UI, name: string, list: Habit[], first: boolean, today: Day): Node {
  const { m, c, el, text, icon, press } = u
  const key = 'habits:' + name,
    open = !m.collapsed.includes(key)
  return el(
    'view',
    {
      key: 'section-' + name,
      style: {
        marginHorizontal: 10,
        marginTop: first ? 13 : 11,
        backgroundColor: c.card,
        borderRadius: 15,
        overflow: 'hidden',
      },
    },
    {},
    press(
      (open ? 'Collapse ' : 'Expand ') + name,
      { collapsed: open ? [...m.collapsed, key] : m.collapsed.filter((k) => k !== key) },
      { height: 41, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 16 },
      text(name, 16, c.text, { fontWeight: '700', flex: 1 }),
      text(String(list.length), 15, c.muted),
      icon(open ? 'ChevronDown' : 'ChevronRight', 20, c.muted, { style: { marginLeft: 5 } }),
    ),
    open && list.map((h) => habitRow(u, h, today)),
  )
}
function mainPage(u: UI, r: HabitRoute): Node {
  const { m, c, box, row, text, press, icon, scroll, fab, sheet, close } = u
  const today = day(m.now),
    prefs = m.data.prefs
  const hide = prefs.habitHideDone === true
  const active = m.data.habits.filter((h) => !h.archived)
  const due = active.filter(
    (h) =>
      (habitDue(h, m.date, prefs.weekStart) || habitSkipped(h, m.date)) &&
      !(hide && habitDone(h, m.date)),
  )
  const all = allSections(u)
  const groups = all
    .map((s) => [s, due.filter((h) => sectionOf(h, all) === s)] as const)
    .filter(([, list]) => list.length > 0)
  const headerButton = (name: string, label: string, patch: Patch) =>
    press(
      label,
      patch,
      { width: 51, height: 56, alignItems: 'center', justifyContent: 'center' },
      icon(name, 24),
    )
  const archived = m.data.habits.length - active.length
  return page(
    u,
    row(
      { height: 56, paddingLeft: 16, paddingRight: 2 },
      text('Habit', 20, c.text, { fontWeight: '700', flex: 1 }),
      headerButton('ChartPie', 'Habit statistics', { panel: 'habits/full/stats', fields: {} }),
      headerButton('PanelLeft', 'Habit log', { panel: 'habits/full/records', fields: {} }),
      headerButton('SlidersHorizontal', 'Habit options', { panel: 'habits/menu', fields: {} }),
    ),
    weekStrip(u, today),
    scroll(
      groups.map(([s, list], i) => sectionCard(u, s, list, i === 0, today)),
      !groups.length &&
        box(
          { alignItems: 'center', paddingTop: active.length ? 80 : 120, paddingHorizontal: 40 },
          box(
            {
              width: 72,
              height: 72,
              borderRadius: 36,
              backgroundColor: c.card,
              alignItems: 'center',
              justifyContent: 'center',
            },
            text('🌱', 34),
          ),
          text(active.length ? 'No habits on this day' : 'Build a good habit', 17, c.text, {
            fontWeight: '700',
            marginTop: 16,
          }),
          text(
            active.length
              ? 'Swipe the week or pick another day.'
              : 'Tap + to pick one from the gallery.',
            14,
            c.sub,
            { marginTop: 6, textAlign: 'center' },
          ),
        ),
    ),
    fab('Add habit', { panel: 'habits/full/gallery', fields: {} }),
    r.sheet === 'menu' &&
      sheet(
        close,
        sheetTitle(u, 'Habits'),
        menuRow(u, 'LayoutGrid', 'Habit gallery', { panel: 'habits/full/gallery', fields: {} }),
        menuRow(u, 'Plus', 'Create a new habit', openEditor(u, custom, '')),
        menuRow(u, 'ListChecks', 'Manage habits', {
          panel: 'habits/full/manage',
          fields: { view: 'active' },
        }),
        menuRow(
          u,
          'Archive',
          'Archived habits',
          { panel: 'habits/full/manage', fields: { view: 'archived' } },
          archived ? String(archived) : '',
        ),
        menuRow(u, hide ? 'Eye' : 'EyeOff', hide ? 'Show completed habits' : 'Hide completed habits', {
          ...close,
          save: { prefs: { ...prefs, habitHideDone: !hide } },
        }),
      ),
    r.log && logSheet(u, r),
  )
}

function galleryPage(u: UI): Node {
  const { m, c, el, box, text, icon, press } = u
  const pick = (categories as readonly string[]).includes(m.fields.category ?? '')
    ? (m.fields.category as Category)
    : 'Suggested'
  // A horizontal swipe across the cards pages to the neighbouring category, like its tab;
  // the ends do not wrap, and nothing pages while the editor or a busy cover is on top.
  const at = categories.indexOf(pick)
  const toCategory = (cat: Category | undefined): Patch | undefined =>
    cat && !m.editor && !m.busy ? { fieldsPatch: { category: cat } } : undefined
  return page(
    u,
    header(u, 'Gallery', u.close),
    el(
      'scroll',
      {
        horizontal: true,
        showsHorizontalScrollIndicator: false,
        style: { flexGrow: 0, marginTop: 3 },
        contentContainerStyle: { paddingHorizontal: 18.35, gap: 4.8 },
      },
      {},
      categories.map((cat) =>
        press(
          cat,
          { fieldsPatch: { category: cat } },
          {
            height: 30,
            minWidth: 47.5,
            borderRadius: 16,
            paddingHorizontal: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: cat === pick ? tone(u).chip : 'transparent',
          },
          text(cat, 13, cat === pick ? c.blue : c.sub),
        ),
      ),
    ),
    el(
      'view',
      { style: { flex: 1 }, pageSwipe: true },
      { swipeLeft: toCategory(categories[at + 1]), swipeRight: toCategory(categories[at - 1]) },
      el(
        'scroll',
        { style: { flex: 1 }, contentContainerStyle: { paddingTop: 16.35, paddingBottom: 4 } },
        {},
        templates[pick].map((t) => {
          const open = openEditor(u, { ...t, ...(t.weekly ? { days: [] } : {}) }, 'habits/full/gallery')
          return el(
            'press',
            {
              key: t.name,
              accessibilityRole: 'button',
              accessibilityLabel: t.name,
              testID: t.name,
              style: {
                marginHorizontal: 16,
                marginBottom: 16.65,
                height: 67.65,
                borderRadius: 15,
                backgroundColor: c.card,
                flexDirection: 'row',
                alignItems: 'center',
                paddingLeft: 16,
              },
            },
            { press: open },
            habitIcon(u, t, 36),
            box(
              { flex: 1, marginLeft: 10 },
              text(t.name, 16, c.text, { fontWeight: '700' }, { numberOfLines: 1 }),
              text(t.quote, 13, c.sub, {}, { numberOfLines: 1 }),
            ),
            press(
              'Add ' + t.name,
              open,
              { width: 56, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
              icon('Plus', 20, tone(u).plus),
            ),
          )
        }),
      ),
    ),
    primary(
      u,
      'Create a new habit',
      'Create a new habit',
      openEditor(u, custom, 'habits/full/gallery'),
      { marginHorizontal: 12, marginTop: 4, marginBottom: 12, height: 44.35 },
    ),
  )
}

const allSections = (u: UI) => habitSections(u.m.data.prefs.habitSections)
function saveHabit(u: UI): Patch {
  const { m } = u,
    f = m.fields,
    today = day(m.now)
  const existing = m.data.habits.find((h) => h.id === f.id)
  const habit = habitFromForm(
    f,
    existing,
    existing?.id ?? newHabitId(m.data.habits, m.now),
    today,
    allSections(u),
  )
  if (typeof habit === 'string') return { error: habit }
  const notify = !!habit.reminder && habit.reminder !== existing?.reminder
  return {
    save: { habits: existing ? replaceHabit(m.data.habits, habit) : [...m.data.habits, habit] },
    panel: existing ? (f.back ?? '') : '',
    fields: {},
    ...(existing ? {} : { date: habit.start > today ? habit.start : today }),
    ...(notify ? { action: 'notify' as const } : {}),
  }
}
const editCard = (u: UI, first: boolean, style: ViewStyle, ...kids: Child[]) =>
  u.box(
    {
      marginHorizontal: 16,
      marginTop: first ? 8 : 16.35,
      borderRadius: 15,
      backgroundColor: u.c.card,
      paddingHorizontal: 16,
      ...style,
    },
    kids,
  )
const cardLabel = (u: UI, s: string, ...right: Child[]) =>
  u.row({ height: 30 }, u.text(s, 16, u.c.text, { flex: 1 }), right)
const editInput = (
  u: UI,
  value: string,
  placeholder: string,
  onChange: (v: string) => Patch,
  style: ViewStyle,
  max: number,
  label = placeholder,
) =>
  u.input(
    value,
    placeholder,
    onChange,
    {
      height: 48,
      borderRadius: 8.5,
      backgroundColor: tone(u).fill,
      paddingHorizontal: 17,
      fontSize: 16,
      ...style,
    } as TextStyle,
    { maxLength: max, accessibilityLabel: label, testID: label },
  )
const bottomButton = (u: UI, label: string, title: string, patch: Patch) =>
  u.press(
    label,
    patch,
    {
      position: 'absolute',
      left: 16,
      right: 16,
      bottom: 15.9,
      height: 44.7,
      borderRadius: 15,
      backgroundColor: u.c.blue,
      alignItems: 'center',
      justifyContent: 'center',
    },
    u.text(title, 16, 'white'),
  )
function editPage(u: UI, r: HabitRoute): Node {
  const { m, c, el, box, row, text, icon, input, press, button, scroll, sheet } = u
  const f = m.fields,
    today = day(m.now),
    prefs = m.data.prefs,
    ws = prefs.weekStart,
    all = allSections(u)
  const toEdit: Patch = { panel: 'habits/full/edit' }
  const creating = !f.id,
    second = creating && f.step === 'schedule'
  const days = parseDays(f.days),
    freq = f.freq === 'weekly' || f.freq === 'interval' ? f.freq : 'days'
  const goal = Number(f.goal) || 1,
    unit = f.unit || 'Count'
  const start = isDay(f.start) ? f.start : today
  const iconNow = { icon: f.icon || custom.icon, color: f.color || custom.color }
  const letter = ((f.name ?? '').trim()[0] ?? 'A').toUpperCase()
  const quote = quotes[(quotes.indexOf(f.quote ?? '') + 1) % quotes.length]!
  const times = [f.reminder, ...(f.additionalTimes ?? '').split(',')].filter(Boolean).sort()
  const updateTimes = (t: string, remove = times.includes(t)) => {
    const next = remove ? times.filter((time) => time !== t) : [...new Set([...times, t])].sort()
    return { reminder: next[0] ?? '', additionalTimes: next.slice(1).join(','), time: '' }
  }
  const nameCards = (first: boolean) => [
    editCard(
      u,
      first,
      { paddingTop: 12, paddingBottom: 16 },
      cardLabel(u, 'Name'),
      editInput(
        u,
        f.name ?? '',
        namePlaceholder,
        (v) => ({ fieldsPatch: { name: v } }),
        { marginTop: 5.75 },
        60,
        'Habit name',
      ),
    ),
    editCard(
      u,
      false,
      { paddingTop: 6, paddingBottom: 14.3 },
      cardLabel(u, 'Icon'),
      row(
        { marginTop: 11.25, marginLeft: -0.35, height: 56, gap: 16 },
        box(
          {
            width: 56,
            height: 56,
            borderRadius: 30.05,
            backgroundColor: iconNow.color + '3c',
            alignItems: 'center',
            justifyContent: 'center',
          },
          habitIcon(u, iconNow, 48),
        ),
        press(
          'Use letter icon',
          { fieldsPatch: { icon: letter, color: letterColor } },
          {
            width: 48,
            height: 48,
            borderRadius: 25.7,
            backgroundColor: letterColor,
            alignItems: 'center',
            justifyContent: 'center',
          },
          text(letter, 30, 'white'),
        ),
      ),
      el(
        'scroll',
        {
          horizontal: true,
          showsHorizontalScrollIndicator: false,
          style: { marginTop: 10.35, flexGrow: 0 },
          contentContainerStyle: { paddingLeft: 4.2, paddingRight: 4.2, gap: 8 },
        },
        {},
        habitIcons[0]!.map((_, j) =>
          el(
            'view',
            { key: 'column-' + j, style: { gap: 8 } },
            {},
            habitIcons.map((line) => {
              const [e, col] = line[j]!
              return press(
                'Icon ' + e,
                { fieldsPatch: { icon: e, color: col } },
                { width: 36, height: 36 },
                habitIcon(u, { icon: e, color: col }, 36),
                f.icon === e &&
                  box(
                    {
                      position: 'absolute',
                      right: -3.6,
                      bottom: -1.8,
                      width: 15,
                      height: 15,
                      borderRadius: 7.5,
                      backgroundColor: c.blue,
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    icon('Check', 11, 'white', { strokeWidth: 3.5 }),
                  ),
              )
            }),
          ),
        ),
      ),
    ),
    editCard(
      u,
      false,
      { paddingTop: 13, paddingBottom: 15.6 },
      cardLabel(
        u,
        'Quote',
        press(
          'New quote',
          { fieldsPatch: { quote } },
          { width: 32, height: 30, alignItems: 'flex-end', justifyContent: 'center' },
          icon('RotateCw', 23, c.blue),
        ),
      ),
      editInput(
        u,
        f.quote ?? '',
        'Quote',
        (v) => ({ fieldsPatch: { quote: v } }),
        { marginTop: 7.4 },
        80,
      ),
    ),
  ]
  const stepper = (
    key: 'weekly' | 'interval',
    min: number,
    max: number,
    label: (n: number) => string,
  ) => {
    const raw = Number(f[key]),
      n = Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : min
    return row(
      { height: 36, justifyContent: 'space-between' },
      button(
        'Minus',
        'Decrease ' + key,
        { fieldsPatch: { [key]: String(Math.max(min, n - 1)) } },
        n > min ? c.text : c.muted,
      ),
      text(label(n), 16, c.text),
      button(
        'Plus',
        'Increase ' + key,
        { fieldsPatch: { [key]: String(Math.min(max, n + 1)) } },
        n < max ? c.text : c.muted,
      ),
    )
  }
  const setting = (label: string, value: string, patch: Patch, ...extra: Child[]) =>
    press(
      label,
      patch,
      { height: 52, flexDirection: 'row', alignItems: 'center' },
      text(label, 16, c.text),
      extra,
      box({ flex: 1 }),
      text(value, 16, c.muted, { marginLeft: 12 }, { numberOfLines: 1 }),
      icon('ChevronRight', 22, c.muted, { style: { marginLeft: 7 } }),
    )
  const optionSwitch = (label: string, key: 'constant' | 'logPrompt') => {
    const on = f[key] === '1'
    const patch: Patch = {
      fieldsPatch: {
        [key]: on ? '' : '1',
        ...(key === 'constant' && !on && !times.length ? updateTimes('09:00') : {}),
      },
    }
    return row(
      { height: 52 },
      press(label, patch, { flex: 1, height: 52, justifyContent: 'center' }, text(label, 16, c.text)),
      el(
        'switch',
        {
          value: on,
          accessibilityLabel: label,
          trackColor: { true: c.blue, false: tone(u).fill },
          thumbColor: '#fff',
        },
        { change: () => patch },
      ),
    )
  }
  const scheduleCards = (first: boolean) => [
    editCard(
      u,
      first,
      { paddingTop: 8, paddingBottom: 24 },
      cardLabel(u, 'Frequency'),
      row(
        { marginTop: 19, marginLeft: 4.5, gap: 25 },
        (
          [
            ['days', 'Daily'],
            ['weekly', 'Weekly'],
            ['interval', 'Interval'],
          ] as const
        ).map(([k, l]) =>
          press(
            l,
            { fieldsPatch: { freq: k } },
            {},
            text(l.toUpperCase(), 14, freq === k ? c.blue : c.muted, {
              fontWeight: '600',
              lineHeight: 16,
            }),
            box({
              marginTop: 6.7,
              height: 3,
              borderRadius: 1.5,
              backgroundColor: freq === k ? c.blue : 'transparent',
            }),
          ),
        ),
      ),
      box(
        { marginTop: 16 },
        freq === 'weekly'
          ? stepper('weekly', 1, 6, (n) => `${n} ${n === 1 ? 'day' : 'days'} per week`)
          : freq === 'interval'
            ? stepper('interval', 2, 365, (n) => `Every ${n} days`)
            : row(
                { justifyContent: 'space-between' },
                weekdayOrder(ws).map((i) => {
                  const on = days.includes(i),
                    name = format(parseISO(shift('2026-12-06', i)), 'EEEE')
                  return press(
                    (on ? 'Skip ' : 'Repeat on ') + name,
                    {
                      fieldsPatch: {
                        days: (on ? days.filter((x) => x !== i) : [...days, i]).sort().join(','),
                      },
                    },
                    {
                      width: 36,
                      height: 36,
                      borderRadius: 19.2,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? c.blue : tone(u).fill,
                    },
                    text(name[0]!, 17, on ? 'white' : c.muted),
                  )
                }),
              ),
      ),
    ),
    editCard(
      u,
      false,
      { paddingRight: 7.7 },
      setting('Goal', goalLabel(goal, unit), { panel: 'habits/full/edit/goal' }),
      setting(
        'Start date',
        format(parseISO(start), start.slice(0, 4) === today.slice(0, 4) ? 'MMM d' : 'MMM d, yyyy'),
        { panel: 'habits/full/edit/start', fieldsPatch: { month: start.slice(0, 7) } },
      ),
      setting(
        'Goal days',
        f.target ? `${f.target} days` : 'Forever',
        { panel: 'habits/full/edit/target' },
        icon('Info', 19, c.sub, { style: { marginLeft: 11 } }),
      ),
    ),
    editCard(
      u,
      false,
      { paddingTop: 12, paddingBottom: 12 },
      cardLabel(
        u,
        'Section',
        press(
          'New section',
          { panel: 'habits/full/edit/section', fieldsPatch: { sectionName: '' } },
          { width: 32, height: 30, alignItems: 'flex-end', justifyContent: 'center' },
          icon('Plus', 22, tone(u).plus),
        ),
      ),
      el(
        'scroll',
        {
          horizontal: true,
          showsHorizontalScrollIndicator: false,
          style: { marginTop: 10, flexGrow: 0 },
          contentContainerStyle: { gap: 10 },
          contentOffset: {
            x: Math.max(0, all.indexOf(f.section || 'Others') * 98 - m.width + 152),
            y: 0,
          },
        },
        {},
        all.map((s) => {
          const on = (all.includes(f.section ?? '') ? f.section : 'Others') === s
          return el(
            'press',
            {
              key: s,
              accessibilityRole: 'button',
              accessibilityLabel: 'Section ' + s,
              testID: 'Section ' + s,
              style: {
                width: 88,
                height: 36,
                borderRadius: 8.5,
                paddingHorizontal: 8,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? c.blue : tone(u).fill,
              },
            },
            { press: { fieldsPatch: { section: s } } },
            text(s, 16, on ? 'white' : c.text, {}, { numberOfLines: 1 }),
          )
        }),
      ),
    ),
    editCard(
      u,
      false,
      { paddingTop: 10 },
      cardLabel(u, 'Reminder'),
      row(
        { marginTop: 10, height: 36 },
        ['09:00', '12:00', '18:00'].map((time) =>
          press(
            'Reminder ' + time,
            { fieldsPatch: updateTimes(time) },
            {
              flex: 1,
              height: 36,
              borderRadius: 8,
              backgroundColor: times.includes(time) ? c.blue : tone(u).fill,
              alignItems: 'center',
              justifyContent: 'center',
              marginRight: 9,
            },
            text(time, 16, times.includes(time) ? 'white' : c.text),
          ),
        ),
        press(
          'Add reminder',
          { panel: 'habits/full/edit/reminder' },
          { height: 36, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4 },
          icon('Plus', 19, c.blue),
          text('Add', 16, c.blue),
        ),
      ),
      ...times
        .filter((t) => !['09:00', '12:00', '18:00'].includes(t))
        .map((t) =>
          row(
            { height: 40 },
            text(formatTime(t, prefs.time24), 16, c.text, { flex: 1 }),
            button('X', 'Remove ' + t, { fieldsPatch: updateTimes(t) }, c.muted),
          ),
        ),
      box({ marginTop: 12, height: 1, backgroundColor: c.line, marginHorizontal: -16 }),
      optionSwitch('Constant Reminder', 'constant'),
      f.constant === '1' &&
        text('Remind me again after 5, 10 and 15 minutes until I reach my goal.', 13, c.sub, {
          marginBottom: 12,
        }),
    ),
    editCard(u, false, {}, optionSwitch('Show habit log on check-in', 'logPrompt')),
  ]
  const done = primary(u, 'Done', 'Done', toEdit, { marginTop: 18 })
  const typed = parseTime(f.time ?? '')
  const setTime: Patch = typed
    ? { ...toEdit, fieldsPatch: updateTimes(typed, false) }
    : { error: 'Enter the reminder as HH:mm, like 08:30.' }
  const month = /^\d{4}-\d{2}$/.test(f.month ?? '') ? f.month! : start.slice(0, 7)
  const added = Array.isArray(prefs.habitSections) ? (prefs.habitSections as string[]) : []
  const sectionName = (f.sectionName ?? '').trim()
  const addSection: Patch = !sectionName
    ? { error: 'Give the section a name.' }
    : all.some((s) => s.toLowerCase() === sectionName.toLowerCase())
      ? {
          ...toEdit,
          fieldsPatch: {
            section: all.find((s) => s.toLowerCase() === sectionName.toLowerCase())!,
            sectionName: '',
          },
        }
      : {
          ...toEdit,
          save: { prefs: { ...prefs, habitSections: [...added, sectionName] } },
          fieldsPatch: { section: sectionName, sectionName: '' },
        }
  const sheets: Record<string, () => Node> = {
    goal: () =>
      sheet(
        toEdit,
        sheetTitle(u, 'Goal'),
        option(u, 'Achieve it all', f.goal === '1', { fieldsPatch: { goal: '1' } }),
        option(u, 'Reach a certain amount', f.goal !== '1', {
          fieldsPatch: { goal: f.goal !== '1' ? (f.goal ?? '2') : '2' },
        }),
        f.goal !== '1' &&
          box(
            { gap: 12, marginTop: 8 },
            row(
              { gap: 10 },
              field(
                u,
                input(
                  f.goal ?? '',
                  'Amount',
                  (v) => ({ fieldsPatch: { goal: v.replace(/\D/g, '').slice(0, 4) } }),
                  { fontSize: 17 },
                  { keyboardType: 'number-pad' },
                ),
              ),
              field(
                u,
                input(
                  f.unit ?? '',
                  'Unit',
                  (v) => ({ fieldsPatch: { unit: v.slice(0, 12) } }),
                  { fontSize: 17 },
                  { maxLength: 12 },
                ),
              ),
            ),
            row(
              { flexWrap: 'wrap', gap: 8 },
              habitUnits.map((x) =>
                chip(u, x, f.unit === x, { fieldsPatch: { unit: x } }, 'Unit ' + x),
              ),
            ),
          ),
        done,
      ),
    start: () =>
      sheet(
        toEdit,
        sheetTitle(u, 'Start date'),
        monthHeader(u, month),
        weekdayRow(u, ws),
        monthGrid(u, month, ws, (d) =>
          press(
            'Start on ' + format(parseISO(d), 'MMMM d, yyyy'),
            { ...toEdit, fieldsPatch: { start: d } },
            {
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: d === start ? c.blue : 'transparent',
            },
            text(
              String(parseISO(d).getDate()),
              15,
              d === start ? 'white' : d === today ? c.blue : c.text,
            ),
          ),
        ),
      ),
    target: () =>
      sheet(
        toEdit,
        sheetTitle(u, 'Goal days'),
        text('The habit ends once it has run this many days. Forever keeps it going.', 14, c.sub, {
          marginBottom: 6,
        }),
        (
          [
            ['', 'Forever'],
            ['7', '7 days'],
            ['21', '21 days'],
            ['30', '30 days'],
            ['100', '100 days'],
            ['365', '365 days'],
          ] as const
        ).map(([k, l]) =>
          option(u, l, (f.target ?? '') === k, { ...toEdit, fieldsPatch: { target: k } }),
        ),
      ),
    section: () =>
      sheet(
        toEdit,
        sheetTitle(u, 'New section'),
        row(
          { gap: 10 },
          field(
            u,
            input(
              f.sectionName ?? '',
              'Section name',
              (v) => ({ fieldsPatch: { sectionName: v.slice(0, 20) } }),
              { fontSize: 17 },
              { maxLength: 20, autoFocus: true },
              { submit: addSection },
            ),
          ),
          primary(u, 'Add section', 'Add', addSection, { width: 80 }),
        ),
      ),
    reminder: () =>
      sheet(
        toEdit,
        sheetTitle(u, 'Reminder'),
        times.length
          ? el(
              'scroll',
              { style: { maxHeight: 156, flexGrow: 0 } },
              {},
              times.map((t) =>
                row(
                  { height: 52, gap: 12 },
                  icon('Bell', 20, c.blue),
                  text(formatTime(t, prefs.time24), 17, c.text, { flex: 1 }),
                  button(
                    'X',
                    times.length === 1 ? 'Remove reminder' : 'Remove ' + t,
                    { fieldsPatch: updateTimes(t) },
                    c.muted,
                  ),
                ),
              ),
            )
          : text('No reminder yet.', 15, c.sub, { marginVertical: 12 }),
        row(
          { gap: 10, marginTop: 4 },
          field(
            u,
            input(
              f.time ?? '',
              'HH:mm',
              (v) => ({ fieldsPatch: { time: v.slice(0, 5) } }),
              { fontSize: 17 },
              { keyboardType: 'numbers-and-punctuation', maxLength: 5 },
              { submit: setTime },
            ),
          ),
          primary(u, 'Set reminder', 'Set', setTime, { width: 80 }),
        ),
        row(
          { flexWrap: 'wrap', gap: 8, marginTop: 14 },
          ['07:00', '08:00', '09:00', '12:00', '18:00', '21:00'].map((t) =>
            chip(
              u,
              formatTime(t, prefs.time24),
              times.includes(t),
              { fieldsPatch: updateTimes(t) },
              'Remind at ' + t,
            ),
          ),
        ),
        done,
      ),
  }
  const back: Patch = second ? { fieldsPatch: { step: '' } } : { panel: f.back ?? '', fields: {} }
  const next: Patch = (f.name ?? '').trim()
    ? { fieldsPatch: { step: 'schedule' } }
    : { error: 'Give the habit a name.' }
  return page(
    u,
    row(
      { height: 56, paddingLeft: 4, paddingRight: 4 },
      button('ArrowLeft', 'Back', back, c.text, 27),
      text(
        creating ? 'New Habit' : 'Edit Habit',
        20,
        c.text,
        { fontWeight: '700', flex: 1, marginLeft: 4.3 },
        { numberOfLines: 1 },
      ),
    ),
    scroll(
      !creating
        ? [nameCards(true), scheduleCards(false)]
        : second
          ? scheduleCards(true)
          : nameCards(true),
    ),
    creating && !second
      ? bottomButton(u, 'Next', 'Next', next)
      : bottomButton(u, 'Save habit', 'Save', saveHabit(u)),
    r.sheet && sheets[r.sheet]?.(),
  )
}

function logSheet(u: UI, r: HabitRoute): Node | null {
  const { m, c, sheet, box, row, text, input, press, icon, button } = u
  const h = r.log && m.data.habits.find((x) => x.id === r.log!.id)
  if (!h || !r.log) return null
  const date = r.log.date,
    today = day(m.now),
    g = goalOf(h)
  const { amount: _amount, note: _note, ...homeFields } = m.fields
  const dismiss: Patch = r.home ? { panel: r.home, fields: homeFields } : u.close
  const typed = m.fields.amount ?? String(amount(h, date))
  const value = Math.max(0, Number(typed) || 0)
  const note = m.fields.note ?? h.notes?.[date] ?? ''
  const save: Patch =
    date > today
      ? { error: "You can't log a day that hasn't come yet." }
      : {
          ...dismiss,
          save: { habits: replaceHabit(m.data.habits, setNote(setLog(h, date, value), date, note)) },
        }
  return sheet(
    dismiss,
    row(
      { gap: 12, marginBottom: 18 },
      habitIcon(u, h, 38, value >= g),
      box(
        { flex: 1 },
        text(h.name, 16, c.text, { fontWeight: '700' }, { numberOfLines: 1 }),
        text(dayLabel(date, today), 14, c.sub, { marginTop: 2 }),
      ),
    ),
    g > 1
      ? row(
          { gap: 6, marginBottom: 14 },
          button('Minus', 'Log one less', { fieldsPatch: { amount: String(Math.max(0, value - 1)) } }),
          field(
            u,
            input(
              typed,
              'Amount',
              (v) => ({ fieldsPatch: { amount: v.replace(/\D/g, '').slice(0, 5) } }),
              { fontSize: 20, textAlign: 'center' },
              { keyboardType: 'number-pad' },
            ),
          ),
          button('Plus', 'Log one more', { fieldsPatch: { amount: String(value + 1) } }),
          text(`/ ${g} ${h.unit}`, 16, c.sub, { marginLeft: 4 }),
        )
      : press(
          value >= 1 ? 'Mark not done' : 'Mark done',
          { fieldsPatch: { amount: value >= 1 ? '0' : '1' } },
          { height: 48, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
          box(
            {
              width: 22,
              height: 22,
              borderRadius: 6,
              borderWidth: 1.6,
              borderColor: value >= 1 ? c.blue : c.muted,
              backgroundColor: value >= 1 ? c.blue : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            },
            value >= 1 && icon('Check', 15, 'white', { strokeWidth: 3 }),
          ),
          text('Done', 16, c.text),
        ),
    box(
      { minHeight: 110, borderRadius: 12, backgroundColor: tone(u).faint, padding: 14 },
      input(
        note,
        'How did it go?',
        (v) => ({ fieldsPatch: { note: v.slice(0, 2000) } }),
        { minHeight: 82, textAlignVertical: 'top' },
        { multiline: true },
      ),
    ),
    row(
      { gap: 10, marginTop: 16 },
      press(
        'Cancel log',
        dismiss,
        {
          flex: 1,
          height: 46,
          borderRadius: 14,
          backgroundColor: tone(u).faint,
          alignItems: 'center',
          justifyContent: 'center',
        },
        text('Cancel', 16, c.text),
      ),
      primary(u, 'Save log', 'Save', save, { flex: 1 }),
    ),
  )
}

function detailPage(u: UI, r: HabitRoute): Node {
  const { m, c, el, box, row, text, icon, press, button, scroll, sheet } = u
  const back: Patch = { panel: m.fields.back ?? '', fields: {} }
  const h = m.data.habits.find((x) => x.id === r.id)
  if (!h)
    return page(
      u,
      header(u, 'Habit', back),
      text('This habit no longer exists.', 15, c.sub, { margin: 20 }),
    )
  const today = day(m.now),
    ws = m.data.prefs.weekStart,
    g = goalOf(h)
  const month = /^\d{4}-\d{2}$/.test(m.fields.month ?? '') ? m.fields.month! : m.date.slice(0, 7)
  const s = streaks(h, today, ws),
    ms = monthStats(h, month, today, ws)
  const edit = openEditor(u, h, r.home)
  const notes = Object.entries(h.notes ?? {})
    .filter(([, n]) => n)
    .sort(([a], [b]) => b.localeCompare(a))
  const confirm = m.fields.confirm === 'delete'
  const { archived: _, ...restored } = h
  const others = m.data.habits.filter((x) => x.id !== h.id)
  const skip =
    r.sheet === 'more' &&
    m.date <= today &&
    !h.archived &&
    (habitSkipped(h, m.date) || (habitDue(h, m.date, ws) && amount(h, m.date) === 0))
      ? habitSwipeActions(m.data.habits, h, m.date, today, 'habit')
      : undefined
  const actions =
    r.sheet === 'more' &&
    sheet(
      { panel: r.home, fieldsPatch: { confirm: '' } },
      sheetTitle(u, h.name),
      menuRow(u, 'Pencil', 'Edit habit details', edit),
      skip &&
        menuRow(u, skip.skipped ? 'Undo2' : 'X', skip.skipped ? 'Unskip this day' : 'Skip this day', {
          ...skip.skip,
          panel: r.home,
          fieldsPatch: { confirm: '' },
        }),
      menuRow(
        u,
        h.archived ? 'ArchiveRestore' : 'Archive',
        h.archived ? 'Restore habit' : 'Archive habit',
        {
          save: {
            habits: replaceHabit(m.data.habits, h.archived ? restored : { ...h, archived: true }),
          },
          ...(h.archived ? { panel: r.home, fieldsPatch: { confirm: '' } } : { panel: '', fields: {} }),
        },
      ),
      menuRow(
        u,
        'Trash2',
        confirm ? 'Tap again to delete for good' : 'Delete habit',
        confirm
          ? { save: { habits: others }, panel: '', fields: {} }
          : { fieldsPatch: { confirm: 'delete' } },
        '',
        c.red,
      ),
    )
  // A habit opens on its progress front; the bottom arrow (tap or swipe up) turns to this history,
  // and pulling the history header down turns back. Only the view field (a navigation field that never
  // holds back a reminder) changes, never the day or month.
  const toHistory: Patch = { fieldsPatch: { view: 'history' } }
  const toProgress: Patch = { fieldsPatch: { view: '' } }
  if (m.fields.view !== 'history') {
    const d = m.date
    const check: Patch =
      d > today
        ? { error: "You can't check in on a day that hasn't come yet." }
        : h.logPrompt && !habitDone(h, d)
          ? logOpen(checkIn(h, d), d, r.home)
          : { save: { habits: replaceHabit(m.data.habits, checkIn(h, d)) } }
    return progressPage(
      u,
      h,
      d,
      { back, more: { panel: r.home + '/more' }, check, history: toHistory },
      actions,
      r.log && logSheet(u, r),
    )
  }
  // A horizontal swipe across the month grid pages months like the header arrows,
  // except while the actions sheet or a log covers the page.
  const first = parseISO(month + '-01')
  const toMonth = (d: Date): Patch | undefined =>
    r.sheet || r.log ? undefined : { fieldsPatch: { month: format(d, 'yyyy-MM') } }
  return page(
    u,
    el(
      'view',
      { testID: 'Habit history header' },
      { swipeDown: toProgress },
      header(
        u,
        h.name,
        back,
        button('Pencil', 'Edit habit', edit),
        button('EllipsisVertical', 'Habit actions', { panel: r.home + '/more' }),
      ),
    ),
    scroll(
      card(
        u,
        { marginTop: 4, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
        habitIcon(u, h, 48, habitDone(h, today)),
        box(
          { flex: 1 },
          text(frequencyLabel(h, ws) + ' · ' + goalLabel(g, h.unit), 14, c.sub),
          !!h.quote && text(h.quote, 15, c.text, { marginTop: 4 }),
        ),
        !!h.archived && text('Archived', 13, c.muted),
      ),
      row(
        { marginHorizontal: 10.66, marginTop: 10, gap: 10 },
        tile(u, 'Monthly check-ins', String(ms.done), 'Days'),
        tile(u, 'Total check-ins', String(totalDays(h)), 'Days'),
      ),
      row(
        { marginHorizontal: 10.66, marginTop: 10, gap: 10 },
        tile(u, 'Monthly check-in rate', String(ms.rate), '%'),
        tile(u, 'Current streak', String(s.current), s.unit, 'Best ' + s.best),
      ),
      card(
        u,
        { marginTop: 10, padding: 12 },
        monthHeader(u, month),
        el(
          'view',
          { pageSwipe: true },
          { swipeLeft: toMonth(addMonths(first, 1)), swipeRight: toMonth(subMonths(first, 1)) },
          weekdayRow(u, ws),
          monthGrid(u, month, ws, (d) => {
            const v = amount(h, d),
              done = v >= g,
              label = format(parseISO(d), 'MMMM d')
            const circle = box(
              {
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: done ? c.blue : 'transparent',
                borderWidth: !done && v > 0 ? 2 : 0,
                borderColor: c.blue,
              },
              text(
                String(parseISO(d).getDate()),
                15,
                done
                  ? 'white'
                  : d > today || !habitDue({ ...h, archived: false }, d, ws)
                    ? c.muted
                    : c.text,
              ),
            )
            return d > today
              ? circle
              : el(
                  'press',
                  {
                    accessibilityRole: 'button',
                    accessibilityLabel: label,
                    testID: (done ? 'Undo ' : 'Check in ') + label,
                  },
                  {
                    press: {
                      save: { habits: replaceHabit(m.data.habits, setLog(h, d, done ? 0 : g)) },
                    },
                    longPress: logOpen(h, d, r.home),
                  },
                  circle,
                )
          }),
        ),
      ),
      card(
        u,
        { marginTop: 10, marginBottom: 12, padding: 16 },
        row(
          {},
          text('Habit Log', 16, c.text, { fontWeight: '700', flex: 1 }),
          press(
            'Write a log',
            logOpen(h, m.date <= today ? m.date : today, r.home),
            { height: 32, width: 40, alignItems: 'flex-end', justifyContent: 'center' },
            icon('NotebookPen', 20, c.blue),
          ),
        ),
        notes.length
          ? notes.map(([d, n]) =>
              press(
                'Log of ' + d,
                logOpen(h, d, r.home),
                { paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, marginTop: 6 },
                text(dayLabel(d, today), 13, c.sub),
                text(n, 15, c.text, { marginTop: 3 }),
              ),
            )
          : text('Long press a day to write how it went.', 14, c.sub, { marginTop: 8 }),
      ),
    ),
    actions,
    r.log && logSheet(u, r),
  )
}

function statsPage(u: UI): Node {
  const { m, c, el, box, row, text, icon, press, button, scroll } = u
  const today = day(m.now),
    ws = m.data.prefs.weekStart
  const start = isDay(m.fields.week) ? weekOf(m.fields.week, ws)[0]! : weekOf(m.date, ws)[0]!
  const week = weekOf(start, ws)
  const active = m.data.habits.filter((h) => !h.archived)
  let checkins = 0,
    due = 0,
    perfect = 0
  for (const d of week.filter((d) => d <= today)) {
    const list = active.filter((h) => habitDue(h, d, ws)),
      finished = list.filter((h) => habitDone(h, d)).length
    checkins += finished
    due += list.length
    if (list.length && finished === list.length) perfect++
  }
  const cell = (h: Habit, d: Day) => {
    const v = amount(h, d),
      done = v >= goalOf(h)
    return box(
      { flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' },
      done
        ? box(
            {
              width: 22,
              height: 22,
              borderRadius: 11,
              backgroundColor: h.color,
              alignItems: 'center',
              justifyContent: 'center',
            },
            icon('Check', 14, '#1d1d1d', { strokeWidth: 3 }),
          )
        : v > 0
          ? box({ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: h.color })
          : d <= today && habitDue(h, d, ws)
            ? box({ width: 6, height: 6, borderRadius: 3, backgroundColor: c.muted })
            : null,
    )
  }
  return page(
    u,
    header(u, 'Statistics', u.close),
    scroll(
      row(
        { marginHorizontal: 4.6, height: 48 },
        button('ChevronLeft', 'Previous week', { fieldsPatch: { week: shift(start, -7) } }, c.text, 20),
        text(
          format(parseISO(week[0]!), 'MMM d') + ' – ' + format(parseISO(week[6]!), 'MMM d, yyyy'),
          16,
          c.text,
          { flex: 1, textAlign: 'center', fontWeight: '700' },
        ),
        button('ChevronRight', 'Next week', { fieldsPatch: { week: shift(start, 7) } }, c.text, 20),
      ),
      row(
        { marginHorizontal: 10.66, gap: 10 },
        tile(u, 'Check-ins', String(checkins), ''),
        tile(u, 'Completion', String(due ? Math.round((checkins / due) * 100) : 0), '%'),
        tile(u, 'Perfect days', String(perfect), ''),
      ),
      card(
        u,
        { marginTop: 10, paddingVertical: 8, paddingHorizontal: 10 },
        row(
          { height: 28 },
          box({ width: 118 }),
          week.map((d) =>
            box(
              { flex: 1, alignItems: 'center' },
              text(format(parseISO(d), 'EEEEE'), 13, d === today ? c.blue : tone(u).week),
            ),
          ),
        ),
        active.length
          ? active.map((h) =>
              el(
                'view',
                { key: h.id, className: 'flex-row items-center' },
                {},
                press(
                  'Statistics of ' + h.name,
                  { panel: 'habits/full/detail/' + h.id, fields: { back: 'habits/full/stats' } },
                  { width: 118, flexDirection: 'row', alignItems: 'center', gap: 8 },
                  habitIcon(u, h, 26),
                  text(h.name, 14, c.text, { flex: 1 }, { numberOfLines: 1 }),
                ),
                week.map((d) => cell(h, d)),
              ),
            )
          : text('Add a habit to see its statistics.', 14, c.sub, { margin: 12 }),
      ),
    ),
  )
}

function recordsPage(u: UI, r: HabitRoute): Node {
  const { m, c, box, row, text, press, scroll } = u
  const today = day(m.now)
  const entries = m.data.habits
    .flatMap((h) =>
      Object.entries(h.notes ?? {})
        .filter(([, n]) => n)
        .map(([d, n]) => ({ h, d, n })),
    )
    .sort((a, b) => b.d.localeCompare(a.d) || a.h.name.localeCompare(b.h.name))
  return page(
    u,
    header(u, 'Habit Log', u.close),
    scroll(
      entries.length
        ? entries.map((e, i) => [
            e.d.slice(0, 7) !== entries[i - 1]?.d.slice(0, 7) &&
              text(format(parseISO(e.d), 'MMMM yyyy'), 14, c.sub, {
                marginHorizontal: 20,
                marginTop: i ? 18 : 6,
                marginBottom: 2,
              }),
            press(
              `Log of ${e.h.name} on ${e.d}`,
              logOpen(e.h, e.d, r.home),
              {
                marginHorizontal: 10.66,
                marginTop: 8,
                padding: 14,
                borderRadius: 15,
                backgroundColor: c.card,
                flexDirection: 'row',
                gap: 12,
              },
              habitIcon(u, e.h, 38, habitDone(e.h, e.d)),
              box(
                { flex: 1 },
                row(
                  { gap: 8 },
                  text(e.h.name, 15, c.text, { fontWeight: '700', flex: 1 }, { numberOfLines: 1 }),
                  text(dayLabel(e.d, today), 13, c.sub),
                ),
                text(e.n, 15, c.text, { marginTop: 4 }),
              ),
            ),
          ])
        : box(
            { alignItems: 'center', paddingTop: 120, paddingHorizontal: 40 },
            text('No habit logs yet', 17, c.text, { fontWeight: '700' }),
            text('Long press a habit to write how it went.', 14, c.sub, {
              marginTop: 6,
              textAlign: 'center',
            }),
          ),
    ),
    r.log && logSheet(u, r),
  )
}

function managePage(u: UI): Node {
  const { m, c, box, row, text, press, button, scroll } = u
  const showArchived = m.fields.view === 'archived',
    ws = m.data.prefs.weekStart
  const list = m.data.habits.filter((h) => !!h.archived === showArchived)
  const set = (h: Habit, archived: boolean): Patch => {
    const { archived: _, ...rest } = h
    return {
      save: { habits: replaceHabit(m.data.habits, archived ? { ...rest, archived } : rest) },
      fieldsPatch: { confirm: '' },
    }
  }
  return page(
    u,
    header(u, 'Manage Habits', u.close),
    row(
      { marginHorizontal: 16, gap: 8, marginBottom: 6 },
      segment(u, 'Active', !showArchived, { fieldsPatch: { view: 'active', confirm: '' } }),
      segment(u, 'Archived', showArchived, { fieldsPatch: { view: 'archived', confirm: '' } }),
    ),
    scroll(
      list.map((h) =>
        card(
          u,
          {
            marginTop: 10,
            paddingLeft: 14,
            paddingRight: 4,
            height: 68,
            flexDirection: 'row',
            alignItems: 'center',
          },
          press(
            'Open ' + h.name,
            { panel: 'habits/full/detail/' + h.id, fields: { back: 'habits/full/manage' } },
            { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' },
            habitIcon(u, h, 38),
            box(
              { flex: 1 },
              text(h.name, 16, c.text, {}, { numberOfLines: 1 }),
              text(
                frequencyLabel(h, ws) + ' · ' + goalLabel(goalOf(h), h.unit),
                13,
                c.sub,
                { marginTop: 2 },
                { numberOfLines: 1 },
              ),
            ),
          ),
          showArchived
            ? [
                button('ArchiveRestore', 'Restore ' + h.name, set(h, false), c.blue),
                m.fields.confirm === h.id
                  ? button(
                      'Trash2',
                      'Confirm delete ' + h.name,
                      {
                        save: { habits: m.data.habits.filter((x) => x.id !== h.id) },
                        fieldsPatch: { confirm: '' },
                      },
                      c.red,
                    )
                  : button('Trash2', 'Delete ' + h.name, { fieldsPatch: { confirm: h.id } }, c.muted),
              ]
            : button('Archive', 'Archive ' + h.name, set(h, true), c.muted),
        ),
      ),
      !list.length &&
        text(showArchived ? 'No archived habits.' : 'No habits yet.', 15, c.sub, {
          textAlign: 'center',
          marginTop: 60,
        }),
    ),
  )
}

/** The Habit tab: the week's habits by section, plus its full-screen pages and sheets (see habitRoute). */
export function habits(u: UI): Node {
  const r = habitRoute(u.m.panel)
  switch (r.page) {
    case 'gallery':
      return galleryPage(u)
    case 'edit':
      return editPage(u, r)
    case 'detail':
      return detailPage(u, r)
    case 'stats':
      return statsPage(u)
    case 'records':
      return recordsPage(u, r)
    case 'manage':
      return managePage(u)
    default:
      return mainPage(u, r)
  }
}
