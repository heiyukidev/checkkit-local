import type { List, Model, Patch, Prefs, Tab, Task } from './model'
import type { Child, Node, UI } from './ui'
import type { ViewStyle } from 'react-native'

export const tabInfo: Record<Tab, { label: string; icon: string }> = {
  tasks: { label: 'Tasks', icon: 'SquareCheck' },
  calendar: { label: 'Calendar', icon: 'CalendarDays' },
  matrix: { label: 'Matrix', icon: 'LayoutGrid' },
  focus: { label: 'Focus', icon: 'CircleDot' },
  habits: { label: 'Habit', icon: 'MapPin' },
  countdown: { label: 'Countdown', icon: 'Hourglass' },
  settings: { label: 'Settings', icon: 'Hexagon' },
}
export const tabOrder: Tab[] = [
  'tasks',
  'calendar',
  'matrix',
  'focus',
  'habits',
  'countdown',
  'settings',
]
const locked: Tab[] = ['tasks', 'settings']
const accents = [
  ['Blue', '#4772fa'],
  ['Green', '#3fae7a'],
  ['Coral', '#f45b61'],
  ['Violet', '#8a5cf5'],
  ['Amber', '#e9a23b'],
  ['Teal', '#1fa8b8'],
] as const

/** Shows or hides a tab. Tasks and Settings stay, so the bar can never strand the user; a new tab goes just before Settings. */
export function toggleTab(tabs: Tab[], tab: Tab): Tab[] {
  if (locked.includes(tab)) return tabs
  if (tabs.includes(tab)) return tabs.filter((t) => t !== tab)
  const at = tabs.indexOf('settings')
  return at < 0 ? [...tabs, tab] : [...tabs.slice(0, at), tab, ...tabs.slice(at)]
}
/** Swaps a tab with the one before it. Settings stays last. */
export function moveTabUp(tabs: Tab[], tab: Tab): Tab[] {
  const at = tabs.indexOf(tab)
  if (at <= 0 || tab === 'settings') return tabs
  const next = [...tabs]
  ;[next[at - 1], next[at]] = [next[at]!, next[at - 1]!]
  return next
}
const prefs = (m: Model, p: Partial<Prefs>): Patch => ({ save: { prefs: { ...m.data.prefs, ...p } } })

const knob = (u: UI, on: boolean) =>
  u.box(
    {
      width: 44,
      height: 26,
      borderRadius: 13,
      padding: 3,
      backgroundColor: on ? u.c.blue : u.c.line,
      alignItems: on ? 'flex-end' : 'flex-start',
    },
    u.box({ width: 20, height: 20, borderRadius: 10, backgroundColor: '#ffffff' }),
  )
const switchProps = (label: string, on: boolean, style: ViewStyle) => ({
  accessibilityRole: 'switch',
  accessibilityLabel: label,
  accessibilityState: { checked: on },
  testID: label,
  style,
})
function toggle(u: UI, label: string, on: boolean, patch: Patch, detail?: string): Node {
  const { c, el, box, text } = u
  return el(
    'press',
    switchProps(label, on, {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 19,
      gap: 14,
    }),
    { press: patch },
    box(
      { flex: 1, paddingVertical: 8 },
      text(label, 17),
      detail && text(detail, 13, c.sub, { marginTop: 2 }),
    ),
    knob(u, on),
  )
}
const card = (u: UI, ...kids: Child[]) =>
  u.box(
    {
      backgroundColor: u.c.card,
      borderRadius: 12,
      marginHorizontal: 16,
      marginBottom: 18,
      overflow: 'hidden',
    },
    kids,
  )
const heading = (u: UI, label: string) =>
  u.text(label, 14, u.c.sub, { marginHorizontal: 21, marginTop: 6, marginBottom: 8 })
function choice(u: UI, label: string, selected: boolean, patch: Patch, shown = label): Node {
  const { c, press, text, icon } = u
  return press(
    label,
    patch,
    { height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 19 },
    text(shown, 17, c.text, { flex: 1 }),
    selected && icon('Check', 20, c.blue),
  )
}

function page(u: UI, title: string, ...kids: Child[]): Node {
  const { c, box, row, text, button, el, close } = u
  return box(
    { flex: 1, backgroundColor: c.bg },
    row(
      { height: 56, paddingHorizontal: 4, gap: 4 },
      button('ChevronLeft', 'Back', close),
      text(title, 19, c.text, { fontWeight: '700', flex: 1 }),
    ),
    el(
      'scroll',
      {
        style: { flex: 1 },
        keyboardShouldPersistTaps: 'handled',
        contentContainerStyle: { paddingTop: 8, paddingBottom: 40 },
      },
      {},
      kids,
    ),
  )
}

function profile(u: UI): Node {
  const { m, c, input, text } = u
  return page(
    u,
    'Profile',
    heading(u, 'Name'),
    card(
      u,
      input(
        m.data.prefs.name,
        'Your name',
        (name) => prefs(m, { name }),
        { height: 50, paddingHorizontal: 19, fontSize: 17 },
        { maxLength: 40, autoCorrect: false, returnKeyType: 'done' },
      ),
    ),
    text(
      'Checkkit keeps your profile, tasks, habits and focus history locally until you delete them. Device backups may include your data. Reminders can appear on the lock screen. Avoid storing medical details. Export a copy or erase local data in Settings.',
      14,
      c.sub,
      { marginHorizontal: 21, lineHeight: 20 },
    ),
  )
}

function tabBar(u: UI): Node {
  const { m, c, el, box, row, text, icon, button } = u
  const tabs = m.data.prefs.tabs
  const line = (tab: Tab) => {
    const { label, icon: name } = tabInfo[tab]
    const on = tabs.includes(tab),
      fixed = locked.includes(tab),
      at = tabs.indexOf(tab)
    return row(
      { minHeight: 54, paddingLeft: 19 },
      icon(name, 21, on ? c.blue : c.sub),
      text(label, 17, c.text, { flex: 1, marginLeft: 14 }),
      on &&
        at > 0 &&
        tab !== 'settings' &&
        button('ArrowUp', 'Move ' + label + ' up', prefs(m, { tabs: moveTabUp(tabs, tab) }), c.sub, 19),
      fixed
        ? box({ width: 63, alignItems: 'center' }, icon('Lock', 17, c.muted))
        : el(
            'press',
            switchProps('Show ' + label, on, { width: 63, height: 50, justifyContent: 'center' }),
            { press: prefs(m, { tabs: toggleTab(tabs, tab) }) },
            knob(u, on),
          ),
    )
  }
  return page(
    u,
    'Tab Bar',
    row(
      {
        marginHorizontal: 16,
        marginBottom: 18,
        height: 58,
        borderRadius: 12,
        backgroundColor: c.card,
        justifyContent: 'space-around',
      },
      tabs.map((t) => icon(tabInfo[t].icon, 22, t === 'settings' ? c.blue : c.sub, { key: t })),
    ),
    heading(u, 'In the tab bar'),
    card(u, tabs.map(line)),
    heading(u, 'More tabs'),
    card(u, tabOrder.filter((t) => !tabs.includes(t)).map(line)),
    text('Tasks and Settings always stay in the tab bar.', 14, c.sub, { marginHorizontal: 21 }),
  )
}

function appearance(u: UI): Node {
  const { m, c, box, row, text, press, icon } = u
  const p = m.data.prefs
  const mode = (theme: Prefs['theme'], label: string) => {
    const dark = theme === 'system' ? m.dark : theme === 'dark',
      on = p.theme === theme
    return press(
      'Theme ' + label,
      prefs(m, { theme }),
      { flex: 1, alignItems: 'center', gap: 8 },
      box(
        {
          width: '100%',
          height: 96,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: on ? c.blue : c.line,
          backgroundColor: dark ? '#000000' : '#f5f5f5',
          padding: 10,
          gap: 6,
        },
        box({ height: 10, width: '55%', borderRadius: 5, backgroundColor: p.accent }),
        box({ height: 8, borderRadius: 4, backgroundColor: dark ? '#363636' : '#e2e2e2' }),
        box({
          height: 8,
          width: '70%',
          borderRadius: 4,
          backgroundColor: dark ? '#363636' : '#e2e2e2',
        }),
      ),
      text(label, 15, on ? c.blue : c.text),
    )
  }
  return page(
    u,
    'Appearance',
    heading(u, 'Theme'),
    row(
      { marginHorizontal: 16, marginBottom: 22, gap: 12 },
      mode('system', 'System'),
      mode('light', 'Light'),
      mode('dark', 'Dark'),
    ),
    heading(u, 'Accent color'),
    card(
      u,
      row(
        { padding: 16, justifyContent: 'space-between' },
        accents.map(([name, color]) =>
          press(
            'Accent ' + name,
            prefs(m, { accent: color }),
            {
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            },
            p.accent === color && icon('Check', 22, '#ffffff', { strokeWidth: 3 }),
          ),
        ),
      ),
    ),
  )
}

function dateTime(u: UI): Node {
  const { m } = u
  const p = m.data.prefs
  const days: [Prefs['weekStart'], string][] = [
    [0, 'Sunday'],
    [1, 'Monday'],
    [6, 'Saturday'],
  ]
  return page(
    u,
    'Date & Time',
    heading(u, 'Start week on'),
    card(
      u,
      days.map(([d, label]) =>
        choice(u, 'Week starts ' + label, p.weekStart === d, prefs(m, { weekStart: d }), label),
      ),
    ),
    heading(u, 'Time format'),
    card(
      u,
      toggle(
        u,
        '24-hour time',
        p.time24,
        prefs(m, { time24: !p.time24 }),
        p.time24 ? '14:30' : '2:30 PM',
      ),
    ),
  )
}

/** A row that reports what the OS allows, with an explanation underneath. */
function accessRow(u: UI, label: string, value: string, ok: boolean, detail: string): Node {
  const { c, box, row, text } = u
  return box(
    { paddingHorizontal: 19, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line },
    row(
      { gap: 14 },
      text(label, 17, c.text, { flex: 1 }),
      text(value, 15, ok ? c.sub : c.red, {}, { testID: label + ' status' }),
    ),
    text(detail, 13, c.sub, { marginTop: 4, lineHeight: 18 }),
  )
}
function alerts(u: UI): Node {
  const { m, c, press, text } = u
  const p = m.data.prefs
  const enabled = p.reminders !== false
  const access = enabled ? m.reminderAccess : undefined
  const link = (label: string, patch: Patch) =>
    press(label, patch, { paddingHorizontal: 22, paddingVertical: 14 }, text(label, 17, c.blue))
  return page(
    u,
    'Sounds & Notifications',
    card(
      u,
      toggle(u, 'Local reminders', enabled, {
        ...prefs(m, { reminders: !enabled }),
        action: enabled ? undefined : 'notify',
      }),
      toggle(u, 'Play sound', p.sound !== false, prefs(m, { sound: p.sound === false })),
      toggle(u, 'Show titles', p.titles !== false, prefs(m, { titles: p.titles === false })),
      access &&
        accessRow(
          u,
          'Notifications',
          access.notifications ? 'Allowed' : 'Off',
          access.notifications,
          access.notifications
            ? 'Checkkit can show reminders on this device.'
            : 'Reminders will not appear until you allow notifications for Checkkit.',
        ),
      access?.exact !== undefined &&
        accessRow(
          u,
          'Exact alarms',
          access.exact ? 'Allowed' : 'Not allowed',
          access.exact,
          access.exact
            ? 'Checkkit can schedule precise reminders. Battery restrictions may still delay delivery.'
            : 'Android may deliver reminders several minutes late. Allow exact alarms for more precise timing.',
        ),
    ),
    text(
      'Notifications are scheduled on this device. Hide titles to keep task and habit names off your lock screen.',
      15,
      c.sub,
      { marginHorizontal: 22, lineHeight: 21, marginBottom: 15 },
    ),
    enabled &&
      !access?.notifications &&
      (access?.canAskAgain === false
        ? link('Open system settings', { action: 'notificationSettings' })
        : link('Allow notifications', { action: 'notify' })),
    access?.exact === false && link('Allow exact alarms', { action: 'exactAlarms' }),
    access?.notifications && link('Test reminder', { action: 'testReminder' }),
    access?.notifications &&
      text('Sends a notification now. No task is created.', 13, c.sub, { marginHorizontal: 22 }),
  )
}
function general(u: UI): Node {
  const { m } = u
  const p = m.data.prefs
  return page(
    u,
    'General',
    card(
      u,
      toggle(u, 'Show completed tasks', p.showCompleted, prefs(m, { showCompleted: !p.showCompleted })),
      toggle(u, 'Show habits in Today', p.showHabit, prefs(m, { showHabit: !p.showHabit })),
    ),
    m.updates &&
      card(
        u,
        toggle(
          u,
          'Automatic updates',
          m.updates.enabled,
          { action: 'toggleUpdates' },
          'Check for updates at launch. Expo receives your IP address, installation ID and update diagnostics. Your notebook stays on this device.',
        ),
        u.text(m.updates.version, 13, u.c.sub, { marginHorizontal: 19, marginVertical: 12 }),
      ),
  )
}

function home(u: UI): Node {
  const { m, c, box, row, text, icon, press, scroll, sheet, close } = u
  const p = m.data.prefs
  const item = (name: string, label: string, patch: Patch, tone = c.text, chevron = true) =>
    press(
      label,
      patch,
      {
        height: 50,
        flexDirection: 'row',
        alignItems: 'center',
        paddingLeft: 19,
        paddingRight: 20,
        gap: 14,
      },
      icon(name, 21, tone === c.text ? c.blue : tone),
      text(label, 16, tone, { flex: 1 }),
      chevron && icon('ChevronRight', 18, c.muted),
    )
  const go = (sub: string): Patch => ({ panel: 'settings/full/' + sub, fields: {} })
  return box(
    { flex: 1, backgroundColor: c.bg },
    row({ height: 56, paddingHorizontal: 16 }, text('Settings', 20, c.text, { fontWeight: '700' })),
    scroll(
      press(
        'Profile',
        go('profile'),
        {
          flexDirection: 'row',
          alignItems: 'center',
          marginHorizontal: 16,
          marginTop: 6,
          marginBottom: 22,
          gap: 16,
        },
        box(
          {
            width: 74,
            height: 74,
            borderRadius: 39,
            backgroundColor: c.dark ? '#5b5b5b' : '#d4d4d4',
            alignItems: 'center',
            justifyContent: 'center',
          },
          icon('UserRound', 44, c.dark ? '#8d8d8d' : '#ffffff'),
        ),
        box(
          { flex: 1, gap: 8 },
          text(p.name || 'Local profile', 20, c.text, { fontWeight: '700' }, { numberOfLines: 1 }),
          row(
            {
              alignSelf: 'flex-start',
              gap: 5,
              paddingHorizontal: 10,
              height: 24,
              borderRadius: 12,
              backgroundColor: c.blue + '26',
            },
            icon('Smartphone', 13, c.blue),
            text('On this device', 13, c.blue),
          ),
        ),
        icon('ChevronRight', 18, c.muted),
      ),
      card(u, item('LayoutDashboard', 'Tab Bar', go('tabbar'))),
      card(
        u,
        item('Palette', 'Appearance', go('appearance')),
        item('Clock', 'Date & Time', go('datetime')),
        item('BellRing', 'Sounds & Notifications', go('notifications')),
        item('SlidersHorizontal', 'General', go('general')),
      ),
      card(
        u,
        item('Download', 'Export data', { action: 'export' }, c.text, false),
        item('ArchiveRestore', 'Restore backup', { panel: 'settings/import', fields: {} }),
        item('Trash2', 'Erase all data', { panel: 'settings/erase', fields: {} }, c.red),
      ),
    ),
    m.panel === 'settings/import' && confirmImport(u),
    m.panel === 'settings/erase' &&
      sheet(
        close,
        text('Erase all data?', 19, c.text, { fontWeight: '700', marginBottom: 10 }),
        text(
          'This deletes every task, list, habit, focus record and countdown on this device, then starts Checkkit fresh. It cannot be undone. Export a copy first to keep one.',
          15,
          c.sub,
          { lineHeight: 21 },
        ),
        row(
          { gap: 12, marginTop: 22 },
          press(
            'Cancel erase',
            close,
            {
              flex: 1,
              height: 46,
              borderRadius: 23,
              backgroundColor: c.line,
              alignItems: 'center',
              justifyContent: 'center',
            },
            text('Cancel', 16, c.text, { fontWeight: '600' }),
          ),
          press(
            'Erase everything',
            { ...close, action: 'erase' },
            {
              flex: 1,
              height: 46,
              borderRadius: 23,
              backgroundColor: c.red,
              alignItems: 'center',
              justifyContent: 'center',
            },
            text('Erase', 16, '#ffffff', { fontWeight: '600' }),
          ),
        ),
      ),
  )
}

/** The Settings tab. Subpages are full screen (`settings/full/...`), so the parent hides the tab bar for them. */
export function settings(u: UI): Node {
  switch (u.m.panel) {
    case 'settings/full/profile':
      return profile(u)
    case 'settings/full/tabbar':
      return tabBar(u)
    case 'settings/full/appearance':
      return appearance(u)
    case 'settings/full/datetime':
      return dateTime(u)
    case 'settings/full/notifications':
      return alerts(u)
    case 'settings/full/general':
      return general(u)
    default:
      return home(u)
  }
}

const features: { tab: Tab; label: string; icon: string }[] = [
  { tab: 'tasks', label: 'Task', icon: 'SquareCheck' },
  { tab: 'calendar', label: 'Calendar', icon: 'CalendarDays' },
  { tab: 'matrix', label: 'Eisenhower Matrix', icon: 'LayoutGrid' },
  { tab: 'focus', label: 'Pomodoro', icon: 'CircleDot' },
  { tab: 'habits', label: 'Habit Tracker', icon: 'MapPin' },
  { tab: 'countdown', label: 'Countdown', icon: 'Hourglass' },
]
const listOptions: { id: string; name: string; icon: string }[] = [
  { id: 'work', name: 'Work', icon: '💼' },
  { id: 'personal', name: 'Personal', icon: '🏠' },
  { id: 'shopping', name: 'Shopping', icon: '🛒' },
  { id: 'learning', name: 'Learning', icon: '📖' },
  { id: 'wishlist', name: 'Wish List', icon: '🎁' },
  { id: 'fitness', name: 'Fitness', icon: '💪' },
]
const themes: { id: string; name: string; theme: Prefs['theme']; accent: string }[] = [
  { id: 'system', name: 'System', theme: 'system', accent: '#4772fa' },
  { id: 'light', name: 'Light', theme: 'light', accent: '#4772fa' },
  { id: 'dark', name: 'Dark', theme: 'dark', accent: '#4772fa' },
  { id: 'sage', name: 'Sage', theme: 'system', accent: '#3fae7a' },
  { id: 'coral', name: 'Coral', theme: 'system', accent: '#f45b61' },
  { id: 'violet', name: 'Violet', theme: 'system', accent: '#8a5cf5' },
]
const csv = (s: string) => s.split(',').filter(Boolean)

/** What the three onboarding steps have chosen so far, read from fields with the current data as the default. */
export function choices(m: Model) {
  const f = m.fields
  const p = m.data.prefs
  return {
    step: Math.min(2, Math.max(0, Number(f.onboardStep) || 0)),
    features: ['tasks', ...csv(f.onboardFeatures ?? p.tabs.join(','))].filter(
      (t, i, all) => all.indexOf(t) === i && features.some((x) => x.tab === t),
    ) as Tab[],
    lists: csv(f.onboardLists ?? m.data.lists.map((l) => l.id).join(',')).filter((id) =>
      listOptions.some((o) => o.id === id),
    ),
    theme:
      themes.find((t) => t.id === f.onboardTheme) ??
      themes.find((t) => t.theme === p.theme && t.accent === p.accent) ??
      themes[0]!,
  }
}

/** Applies the onboarding choices: tabs, lists and theme, keeping Inbox, Welcome and any list the options don't name. */
export function finishOnboarding(m: Model): Patch {
  const pick = choices(m)
  const tabs: Tab[] = [
    ...features.filter((x) => pick.features.includes(x.tab)).map((x) => x.tab),
    'settings',
  ]
  const optional = new Set(listOptions.map((o) => o.id))
  const existing = m.data.lists
  const chosen: List[] = listOptions
    .filter((o) => pick.lists.includes(o.id))
    .map(
      (o) =>
        existing.find((l) => l.id === o.id) ?? {
          id: o.id,
          name: o.name,
          icon: o.icon,
          color: '#4772fa',
          sections: [],
        },
    )
  const lists = [
    ...existing.filter((l) => l.id === 'inbox'),
    ...chosen,
    ...existing.filter((l) => l.id !== 'inbox' && !optional.has(l.id)),
  ]
  const removed = new Set(
    existing.filter((l) => optional.has(l.id) && !pick.lists.includes(l.id)).map((l) => l.id),
  )
  const moved = m.data.tasks.some((t) => removed.has(t.list))
  const tasks: Task[] = m.data.tasks.map((t) =>
    removed.has(t.list) ? { ...t, list: 'inbox', section: '' } : t,
  )
  return {
    save: {
      onboarded: true,
      lists,
      ...(moved ? { tasks } : {}),
      prefs: { ...m.data.prefs, tabs, theme: pick.theme.theme, accent: pick.theme.accent },
    },
    fields: {},
    panel: '',
    ...(tabs.includes(m.tab) ? {} : { tab: 'tasks' as Tab }),
    ...(removed.has(m.list) ? { list: 'inbox' } : {}),
  }
}

function preview(u: UI, pick: ReturnType<typeof choices>): Node {
  const { m, c, box, row, text, icon } = u
  const frame = (bg: string, ...kids: Child[]) =>
    box(
      {
        width: 228,
        height: 212,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: bg,
        padding: 14,
        overflow: 'hidden',
      },
      kids,
    )
  const sample = (ink: string, accent: string) =>
    box(
      { flex: 1, gap: 11 },
      row({ gap: 6 }, icon('Menu', 15, ink), text('Today', 16, ink, { fontWeight: '700' })),
      ['Pick up coffee', 'Review the project', 'Call Alex'].map((title, i) =>
        row(
          { gap: 8 },
          box(
            {
              width: 13,
              height: 13,
              borderRadius: 4,
              borderWidth: 1.5,
              borderColor: i === 0 ? accent : c.muted,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: i === 0 ? accent : 'transparent',
            },
            i === 0 && icon('Check', 11, 'white'),
          ),
          text(title, 13, i === 0 ? c.muted : ink, {
            flex: 1,
            textDecorationLine: i === 0 ? 'line-through' : 'none',
          }),
          i === 2 && text('4 PM', 11, accent),
        ),
      ),
    )
  if (pick.step === 0)
    return frame(
      c.card,
      sample(c.text, c.blue),
      row(
        { height: 40, justifyContent: 'space-around', borderTopWidth: 1, borderTopColor: c.line },
        [
          ...features.filter((x) => pick.features.includes(x.tab)).map((x) => x.tab),
          'settings' as Tab,
        ].map((t, i) => icon(tabInfo[t].icon, 18, i === 0 ? c.blue : c.sub, { key: t })),
      ),
    )
  if (pick.step === 1) {
    const rows = [
      { id: 'inbox', icon: '📥', name: 'Inbox' },
      ...listOptions.filter((o) => pick.lists.includes(o.id)),
      { id: 'welcome', icon: '👋', name: 'Welcome' },
    ]
    return frame(
      c.card,
      text('Lists', 14, c.sub, { marginBottom: 6 }),
      rows
        .slice(0, 7)
        .map((l) => row({ height: 24, gap: 8 }, text(l.icon, 13), text(l.name, 14, c.text))),
    )
  }
  const t = pick.theme,
    dark = t.theme === 'system' ? m.dark : t.theme === 'dark'
  return frame(
    dark ? '#010101' : '#f5f5f5',
    sample(dark ? '#ededed' : '#242424', t.accent),
    box(
      {
        position: 'absolute',
        right: 14,
        bottom: 14,
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: t.accent,
        alignItems: 'center',
        justifyContent: 'center',
      },
      icon('Plus', 20, '#ffffff'),
    ),
  )
}

/** The three-step first run: features become tabs, lists are created, and the theme is applied when the last step continues. */
export function onboarding(u: UI): Node {
  const { m, c, el, box, row, text, icon, press, button } = u
  const pick = choices(m)
  const width = Math.min(m.width, 480) - 40
  const set = (fieldsPatch: Record<string, string>): Patch => ({ fieldsPatch })
  const flip = (all: string[], id: string) =>
    (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]).join(',')
  const tile = (
    label: string,
    selected: boolean,
    patch: Patch,
    lead: Child,
    cols = 2,
    disabled = false,
  ) =>
    el(
      'press',
      {
        key: label,
        accessibilityRole: 'checkbox',
        accessibilityLabel: label,
        accessibilityState: { checked: selected, disabled },
        testID: label,
        style: {
          width: (width - 12 * (cols - 1)) / cols,
          minHeight: 56,
          borderRadius: 12,
          borderWidth: 1.5,
          borderColor: selected ? c.blue : c.card,
          backgroundColor: c.card,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
        },
      },
      disabled ? {} : { press: patch },
      lead,
      text(label, 15, c.text, { flex: 1 }, { numberOfLines: 2 }),
      box(
        {
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: selected ? 0 : 1.5,
          borderColor: c.muted,
          backgroundColor: selected ? c.blue : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        },
        selected && icon('Check', 13, '#ffffff', { strokeWidth: 3 }),
      ),
    )
  const steps = [
    {
      title: 'Choose the features you need',
      tiles: features.map((x) =>
        tile(
          x.label,
          pick.features.includes(x.tab),
          set({ onboardFeatures: flip(pick.features, x.tab) }),
          icon(x.icon, 20, c.blue),
          2,
          x.tab === 'tasks',
        ),
      ),
    },
    {
      title: 'Choose the lists you need',
      tiles: listOptions.map((o) =>
        tile(
          o.name,
          pick.lists.includes(o.id),
          set({ onboardLists: flip(pick.lists, o.id) }),
          text(o.icon, 18),
        ),
      ),
    },
    {
      title: 'Choose your favorite theme',
      tiles: themes.map((t) =>
        press(
          'Theme ' + t.name,
          set({ onboardTheme: t.id }),
          { width: (width - 24) / 3, alignItems: 'center', gap: 6 },
          box(
            {
              width: '100%',
              height: 84,
              borderRadius: 12,
              borderWidth: 2,
              borderColor: pick.theme.id === t.id ? c.blue : c.card,
              backgroundColor: (t.theme === 'system' ? m.dark : t.theme === 'dark')
                ? '#000000'
                : '#f5f5f5',
              padding: 9,
              gap: 6,
            },
            box({ height: 9, width: '60%', borderRadius: 5, backgroundColor: t.accent }),
            box({ height: 7, borderRadius: 4, backgroundColor: '#8888884d' }),
            box({ height: 7, width: '70%', borderRadius: 4, backgroundColor: '#8888884d' }),
          ),
          text(t.name, 14, pick.theme.id === t.id ? c.blue : c.text),
        ),
      ),
    },
  ]
  const step = steps[pick.step]!
  const next: Patch = pick.step < 2 ? set({ onboardStep: String(pick.step + 1) }) : finishOnboarding(m)
  return box(
    { flex: 1, backgroundColor: c.bg },
    row(
      { height: 56, paddingHorizontal: 4 },
      pick.step > 0
        ? button('ChevronLeft', 'Previous step', set({ onboardStep: String(pick.step - 1) }))
        : box({ width: 48 }),
      row(
        { flex: 1, justifyContent: 'center', gap: 6 },
        [0, 1, 2].map((i) =>
          box({
            width: i === pick.step ? 18 : 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: i === pick.step ? c.blue : c.line,
          }),
        ),
      ),
      box({ width: 48 }),
    ),
    el(
      'scroll',
      {
        style: { flex: 1 },
        contentContainerStyle: { paddingHorizontal: 20, paddingBottom: 16, alignItems: 'center' },
      },
      {},
      box({ height: 228, justifyContent: 'center' }, preview(u, pick)),
      text(step.title, 22, c.text, { fontWeight: '700', textAlign: 'center', marginTop: 12 }),
      text('You can change this later in Settings.', 14, c.sub, {
        textAlign: 'center',
        marginTop: 6,
        marginBottom: 20,
      }),
      row({ width, flexWrap: 'wrap', gap: 12 }, step.tiles),
    ),
    press(
      'Continue',
      next,
      {
        marginHorizontal: 20,
        marginBottom: 16,
        marginTop: 8,
        height: 50,
        borderRadius: 25,
        backgroundColor: c.blue,
        alignItems: 'center',
        justifyContent: 'center',
      },
      text('Continue', 17, '#ffffff', { fontWeight: '600' }),
    ),
  )
}

function confirmImport(u: UI) {
  const { sheet, close, c, text, press } = u
  // The iOS file picker presents from this modal. Keep its presenter mounted until it returns.
  if (u.m.busy) return sheet({}, text(u.m.busy, 17, c.text))
  return sheet(
    close,
    text('Restore a backup?', 19, c.text, { fontWeight: '700' }),
    text(
      'Choosing a valid Checkkit backup replaces all data on this device. Export a copy first to keep your current tasks and attachments.',
      16,
      c.sub,
      { marginVertical: 16 },
    ),
    press(
      'Choose backup',
      { busy: 'Restoring backup…', action: 'import' },
      { paddingVertical: 16 },
      text('Choose backup', 16, c.blue),
    ),
    press('Cancel restore', close, { paddingVertical: 16 }, text('Cancel', 16)),
  )
}
export function recovery(u: UI) {
  const { box, press, text, c, m, close } = u
  return box(
    { flex: 1, padding: 28, justifyContent: 'center', gap: 18 },
    text('Unable to open your data', 22, c.text, { fontWeight: '700' }),
    text(
      'Checkkit has left the saved copy untouched. If this file came from a newer version, try updating the app first.',
      16,
      c.sub,
    ),
    press(
      'Export original data',
      { action: 'raw' },
      { paddingVertical: 12 },
      text('Export original data', 16, c.blue),
    ),
    press(
      'Restore backup',
      { panel: 'settings/import' },
      { paddingVertical: 12 },
      text('Restore backup', 16, c.blue),
    ),
    press(
      'Reset Checkkit',
      { panel: 'reset' },
      { paddingVertical: 12 },
      text('Reset Checkkit', 16, c.red),
    ),
    m.panel === 'settings/import' && confirmImport(u),
    m.panel === 'reset' &&
      u.sheet(
        close,
        text('Permanently erase the saved data and all attachments?', 18),
        press('Cancel', close, { paddingVertical: 18 }, text('Cancel', 16, c.blue)),
        press(
          'Erase everything',
          { ...close, action: 'erase' },
          { paddingVertical: 16 },
          text('Erase everything', 16, c.red),
        ),
      ),
  )
}
