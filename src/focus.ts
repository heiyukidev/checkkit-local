import { soundChoices } from './noise'
import { format } from 'date-fns'
import { tasksInOpenLists, day, type Data, type Patch, type Timer } from './model'
import type { ViewStyle } from 'react-native'
import type { Child, Node, Props, UI } from './ui'

// Timer contract: `duration` is the length of the current session in seconds (focus or break),
// `elapsed` the seconds banked by earlier runs, `started` the epoch ms of the current run or null.
// The focus length survives a break in `prefs.focusMinutes`, since a break overwrites `duration`.

export const defaultFocusMinutes = 25
export const defaultBreakMinutes = 5
const minRecordSeconds = 60

export const spent = (t: Timer, now: number) =>
  t.elapsed + (t.started === null ? 0 : Math.max(0, now - t.started) / 1000)
export const isActive = (t: Timer) => t.started !== null || t.elapsed > 0
export const breakSeconds = (t: Timer) => Math.round((t.breakMinutes ?? defaultBreakMinutes) * 60)
export function focusSeconds(d: Data) {
  const minutes = Number(d.prefs.focusMinutes)
  if (Number.isFinite(minutes) && minutes > 0) return Math.round(minutes * 60)
  return !d.timer.rest && d.timer.duration > 0 ? d.timer.duration : defaultFocusMinutes * 60
}

/** When the running pomo session ends, in epoch ms; null when paused, idle or a stopwatch. */
export const timerEndsAt = (t: Timer) =>
  t.mode === 'pomo' && t.started !== null ? t.started + (t.duration - t.elapsed) * 1000 : null

/** Returns `timer` itself unless the running pomo session has ended by `now`. A break never starts by itself. */
export function advanceTimer(timer: Timer, now: number): Timer {
  const end = timerEndsAt(timer)
  if (end === null || now < end) return timer
  if (timer.rest) return { ...timer, rest: false, started: null, elapsed: 0 }
  const session = {
    start: end - timer.duration * 1000,
    seconds: timer.duration,
    label: timer.label || 'Focus',
  }
  return {
    ...timer,
    history: [...timer.history, session],
    rest: true,
    duration: breakSeconds(timer),
    started: null,
    elapsed: 0,
  }
}

/** Ends the session early, keeping it in history when it lasted at least a minute. Skipped breaks are not kept. */
export function stopTimer(d: Data, now: number): Timer {
  const t = d.timer
  const seconds = Math.floor(spent(t, now))
  const keep = !t.rest && seconds >= minRecordSeconds
  const history = keep
    ? [...t.history, { start: now - seconds * 1000, seconds, label: t.label || 'Focus' }]
    : t.history
  return { ...t, history, rest: false, started: null, elapsed: 0, duration: focusSeconds(d) }
}

export const clock = (total: number) => {
  const s = Math.max(0, Math.floor(total)),
    h = Math.floor(s / 3600),
    mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0'),
    ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
export const minutesText = (seconds: number) => {
  const m = Math.round(seconds / 60),
    h = Math.floor(m / 60)
  return h > 0 ? (m % 60 ? `${h}h ${m % 60}m` : `${h}h`) : `${m}m`
}

const wholeMinutes = (s: string | undefined, max: number) => {
  const n = Number((s ?? '').trim())
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null
}

/** Reads the manual-record sheet's fields; null while they don't describe a finished session. */
export function recordFromFields(f: Record<string, string>, now: number, fallbackLabel: string) {
  const date = (f.recDate ?? '').trim(),
    time = (f.recStart ?? '').trim()
  const minutes = wholeMinutes(f.recMinutes, 24 * 60)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(time) || minutes === null)
    return null
  const [y, mo, dd] = date.split('-').map(Number),
    [hh, mi] = time.split(':').map(Number)
  const start = new Date(y, mo - 1, dd, hh, mi).getTime()
  if (new Date(start).getDate() !== dd || start + minutes * 60_000 > now) return null
  return { start, seconds: minutes * 60, label: (f.recLabel ?? '').trim() || fallbackLabel || 'Focus' }
}

const ringSize = (width: number) => Math.min(286, Math.round((width || 411) * 0.696))
const parentPanel = (panel: string) => panel.slice(0, panel.lastIndexOf('/'))

export function focus(u: UI): Node {
  const { m, c, el, box, row, text, icon, press, input, close, sheet } = u
  const d = m.data,
    t = d.timer,
    now = m.now
  const save = (timer: Timer, extra: Partial<Data> = {}): Patch => ({ save: { ...extra, timer } })
  const active = isActive(t),
    running = t.started !== null
  const linked = t.label && t.label !== 'Focus' ? t.label : ''
  const time = (ms: number) => format(ms, d.prefs.time24 ? 'HH:mm' : 'h:mm a')

  const pill = (label: string, patch: Patch, filled: boolean, style: ViewStyle = {}) =>
    press(
      label,
      patch,
      {
        width: 166,
        height: 48,
        borderRadius: 25.5,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? c.blue : 'transparent',
        borderWidth: filled ? 0 : 1.5,
        borderColor: c.blue,
        ...style,
      },
      text(label, 16, filled ? '#ffffff' : c.blue),
    )
  const back = (label: string, patch: Patch) =>
    press(
      label,
      patch,
      { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
      icon('ArrowLeft', 24),
    )
  const topBar = (title: string, dismiss: Patch, ...right: Child[]) =>
    row(
      { height: 56, paddingRight: 4 },
      back('Back', dismiss),
      text(title, 20, c.text, { flex: 1, fontWeight: '600' }),
      right,
    )
  const keyed = (key: string, style: ViewStyle, ...kids: Child[]) =>
    el('view', { key, style }, {}, kids)
  const card = (...kids: Child[]) =>
    box(
      {
        backgroundColor: c.card,
        borderRadius: 14,
        marginHorizontal: 16,
        marginBottom: 12,
        padding: 16,
      },
      kids,
    )
  const field = (key: string, label: string, props: Props = {}) =>
    box(
      { marginBottom: 14 },
      text(label, 13, c.sub, { marginBottom: 6 }),
      input(
        m.fields[key] ?? '',
        label,
        (v) => ({ fieldsPatch: { [key]: v } }),
        {
          fontSize: 17,
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: 10,
          backgroundColor: c.dark ? '#2a2a2a' : '#f0f0f0',
        },
        props,
      ),
    )
  const sheetTitle = (title: string, dismiss: Patch, action?: Child) =>
    row(
      { marginBottom: 16 },
      text(title, 19, c.text, { flex: 1, fontWeight: '600' }),
      action ??
        press(
          'Close',
          dismiss,
          { width: 40, height: 40, alignItems: 'flex-end', justifyContent: 'center' },
          icon('X', 22, c.sub),
        ),
    )

  function ring(): Node {
    const size = ringSize(m.width),
      r = size / 2
    const mark = (key: string, deg: number, w: number, h: number, radius: number, color: string) =>
      el('view', {
        key,
        style: {
          position: 'absolute',
          left: r - w / 2,
          top: r - h / 2,
          width: w,
          height: h,
          borderRadius: Math.min(w, h) / 2,
          backgroundColor: color,
          transform: [{ rotate: `${deg}deg` }, { translateY: -radius }],
        },
      })
    const digits =
      t.mode === 'stopwatch'
        ? spent(t, now)
        : active
          ? Math.ceil(t.duration - spent(t, now) - 1e-9)
          : t.rest
            ? breakSeconds(t)
            : focusSeconds(d)
    let marks: Node[]
    if (t.mode === 'stopwatch') {
      const ticks = 100,
        lit = active ? Math.floor(((spent(t, now) % 60) / 60) * ticks) + 1 : 0
      marks = Array.from({ length: ticks }, (_, i) =>
        mark(`t${i}`, (i * 360) / ticks, 1.6, 14, r - 8, i < lit ? c.blue : c.line),
      )
    } else {
      const segments = 120,
        progress = active && t.duration > 0 ? Math.min(1, spent(t, now) / t.duration) : 0
      const lit = Math.round(progress * segments),
        seg = ((2 * Math.PI * (r - 1.5)) / segments) * 1.15
      marks = [
        el('view', {
          key: 'base',
          style: {
            position: 'absolute',
            left: 0,
            top: 0,
            width: size,
            height: size,
            borderRadius: r,
            borderWidth: 3,
            borderColor: c.dark ? '#1a1a1a' : c.line,
          },
        }),
        ...Array.from({ length: lit }, (_, i) =>
          mark(`p${i}`, ((i + 0.5) * 360) / segments, seg, 3, r - 1.5, c.blue),
        ),
      ]
    }
    return box(
      { width: size, height: size, alignItems: 'center', justifyContent: 'center' },
      marks,
      text(
        clock(digits),
        Math.round(size * 0.17),
        c.text,
        { fontWeight: '400', letterSpacing: 3.5, fontVariant: ['tabular-nums'] },
        { testID: 'Timer digits' },
      ),
    )
  }

  function controls(): Child {
    const start = (patch: Partial<Timer>) => save({ ...t, ...patch, started: now })
    const pause = save({ ...t, elapsed: spent(t, now), started: null })
    const end = save(stopTimer(d, now))
    if (t.mode === 'pomo' && t.rest)
      return running
        ? pill('Skip break', end, false)
        : [
            pill(
              'Start break',
              active ? start({}) : start({ duration: breakSeconds(t), elapsed: 0 }),
              true,
            ),
            pill('Skip break', end, false, { marginTop: 16 }),
          ]
    if (running) return pill('Pause', pause, false)
    if (active) return [pill('Continue', start({}), true), pill('End', end, false, { marginTop: 16 })]
    if (t.mode === 'stopwatch') return pill('Start', start({ elapsed: 0 }), true)
    const length = focusSeconds(d)
    // Kept in prefs so the focus length comes back after a break has overwritten `duration`.
    return pill(
      'Start',
      {
        save: {
          timer: { ...t, duration: length, elapsed: 0, rest: false, started: now },
          prefs: { ...d.prefs, focusMinutes: length / 60 },
        },
      },
      true,
    )
  }

  const recordOpen = (panel: string): Patch => ({
    panel,
    fields: {
      recDate: day(now),
      recStart: format(now - defaultFocusMinutes * 60_000, 'HH:mm'),
      recMinutes: String(defaultFocusMinutes),
      recLabel: t.label,
    },
  })
  const durationOpen: Patch = {
    panel: 'focus/duration',
    fields: {
      durFocus: String(Math.round(focusSeconds(d) / 60)),
      durBreak: String(t.breakMinutes ?? defaultBreakMinutes),
    },
  }

  function main(): Node {
    const spacing = Math.max(
      12,
      Math.min(
        44,
        (m.height - 155 - 90 - ringSize(m.width) - ((t.rest || active) && !running ? 118 : 51)) / 4,
      ),
    )
    const modeTab = (mode: Timer['mode'], label: string) => {
      const on = t.mode === mode
      const patch: Patch =
        on || active
          ? {}
          : save({
              ...t,
              mode,
              rest: false,
              started: null,
              elapsed: 0,
              duration: mode === 'pomo' ? focusSeconds(d) : t.duration,
            })
      return press(
        label,
        patch,
        { height: 56, justifyContent: 'center', marginRight: m.width < 375 ? 12 : 25 },
        text(label, 18, on ? c.text : c.muted, { fontWeight: '700' }),
        on &&
          box({
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 6,
            height: 3,
            borderRadius: 2,
            backgroundColor: c.blue,
          }),
      )
    }
    const headerButton = (name: string, label: string, patch: Patch) =>
      press(
        label,
        patch,
        { width: m.width < 375 ? 42 : 51, height: 56, alignItems: 'center', justifyContent: 'center' },
        icon(name, 24),
      )
    const label = t.mode === 'pomo' && t.rest ? null : t.label || 'Focus'
    return box(
      { flex: 1, alignItems: 'center' },
      row(
        { alignSelf: 'stretch', height: 56, paddingLeft: 16 },
        modeTab('pomo', 'Pomo'),
        modeTab('stopwatch', 'Stopwatch'),
        box({ flex: 1 }),
        headerButton('ChartPie', 'Focus statistics', { panel: 'focus/full/stats' }),
        headerButton('Plus', 'Add focus record', recordOpen('focus/record')),
        headerButton('EllipsisVertical', 'Focus menu', { panel: 'focus/menu' }),
      ),
      label === null
        ? row(
            { marginTop: spacing, height: 30 },
            icon('Coffee', 20, c.sub),
            text('Break', 19, c.text, { marginLeft: 8 }),
          )
        : press(
            'Link a task',
            { panel: 'focus/full/link', fields: { focusSearch: '' } },
            {
              marginTop: spacing,
              height: 30,
              flexDirection: 'row',
              alignItems: 'center',
              maxWidth: '80%',
            },
            text(label, 16, c.text, {}, { numberOfLines: 1 }),
            icon('ChevronRight', 19, c.muted, { style: { position: 'absolute', right: -22 } }),
          ),
      box({ marginTop: spacing }, ring()),
      box({ marginTop: spacing * 2, alignItems: 'center' }, controls()),
    )
  }

  function stats(): Node {
    const today = day(now),
      history = [...t.history].sort((a, b) => b.start - a.start)
    const todays = history.filter((h) => day(h.start) === today)
    const total = (list: typeof history) => list.reduce((s, h) => s + h.seconds, 0)
    const tile = (label: string, value: string) =>
      box(
        { flex: 1 },
        text(label, 13, c.sub),
        text(value, 24, c.text, { fontWeight: '600', marginTop: 4 }),
      )
    const groups: { day: string; items: typeof history }[] = []
    for (const h of history.slice(0, 300)) {
      const key = day(h.start),
        last = groups[groups.length - 1]
      if (last?.day === key) last.items.push(h)
      else groups.push({ day: key, items: [h] })
    }
    const remove = (h: (typeof history)[number]) =>
      save({ ...t, history: t.history.filter((x) => x !== h) })
    return box(
      { flex: 1, backgroundColor: c.bg },
      topBar(
        'Focus Statistics',
        close,
        press(
          'Add focus record',
          recordOpen('focus/full/stats/record'),
          { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
          icon('Plus', 24),
        ),
      ),
      el(
        'scroll',
        { style: { flex: 1 }, contentContainerStyle: { paddingBottom: 32, paddingTop: 4 } },
        {},
        card(
          text('Overview', 15, c.text, { fontWeight: '600', marginBottom: 14 }),
          row(
            { marginBottom: 16 },
            tile("Today's sessions", String(todays.length)),
            tile("Today's focus", minutesText(total(todays))),
          ),
          row(
            {},
            tile('Total sessions', String(history.length)),
            tile('Total focus', minutesText(total(history))),
          ),
        ),
        groups.length === 0
          ? text('No focus records yet. Start a timer or add one by hand.', 15, c.sub, {
              textAlign: 'center',
              marginTop: 32,
              marginHorizontal: 32,
            })
          : groups.map((g) =>
              keyed(
                g.day,
                {
                  backgroundColor: c.card,
                  borderRadius: 14,
                  marginHorizontal: 16,
                  marginBottom: 12,
                  padding: 16,
                },
                text(
                  g.day === today ? 'Today' : format(g.items[0].start, 'EEE, MMM d, yyyy'),
                  15,
                  c.text,
                  { fontWeight: '600', marginBottom: 6 },
                ),
                g.items.map((h) =>
                  keyed(
                    `${h.start}-${h.seconds}-${h.label}`,
                    { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
                    icon('Timer', 20, c.blue),
                    box(
                      { flex: 1, marginLeft: 12 },
                      text(h.label, 16, c.text, {}, { numberOfLines: 1 }),
                      text(`${time(h.start)} – ${time(h.start + h.seconds * 1000)}`, 13, c.sub, {
                        marginTop: 2,
                      }),
                    ),
                    text(minutesText(h.seconds), 15, c.sub),
                    press(
                      `Delete record ${time(h.start)} ${h.label}`,
                      remove(h),
                      { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },
                      icon('Trash2', 18, c.muted),
                    ),
                  ),
                ),
              ),
            ),
      ),
    )
  }

  function linkTask(): Node {
    const q = (m.fields.focusSearch ?? '').trim().toLowerCase()
    const open = tasksInOpenLists(d)
      .filter(
        (task) =>
          !task.completed &&
          !task.deleted &&
          task.kind !== 'note' &&
          task.title.trim() &&
          (!q || task.title.toLowerCase().includes(q)),
      )
      .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || b.created - a.created)
      .slice(0, 200)
    const listName = (id: string) => d.lists.find((l) => l.id === id)?.name ?? ''
    const pick = (label: string): Patch => ({ ...close, save: { timer: { ...t, label } } })
    const choice = (
      key: string,
      label: string,
      title: string,
      sub: string,
      selected: boolean,
      patch: Patch,
    ) =>
      el(
        'press',
        {
          key,
          accessibilityRole: 'button',
          accessibilityLabel: label,
          testID: label,
          style: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 18 },
        },
        { press: patch },
        icon(selected ? 'CircleCheck' : 'Circle', 20, selected ? c.blue : c.muted),
        box(
          { flex: 1, marginLeft: 14 },
          text(title, 16, c.text, {}, { numberOfLines: 1 }),
          sub && text(sub, 13, c.sub, { marginTop: 2 }),
        ),
      )
    return box(
      { flex: 1, backgroundColor: c.bg },
      topBar('Select Task', close),
      row(
        {
          marginHorizontal: 16,
          marginBottom: 8,
          paddingHorizontal: 12,
          height: 42,
          borderRadius: 10,
          backgroundColor: c.card,
        },
        icon('Search', 18, c.muted),
        input(
          m.fields.focusSearch ?? '',
          'Search tasks',
          (v) => ({ fieldsPatch: { focusSearch: v } }),
          { flex: 1, marginLeft: 8 },
        ),
      ),
      el(
        'scroll',
        {
          style: { flex: 1 },
          keyboardShouldPersistTaps: 'handled',
          contentContainerStyle: { paddingBottom: 32 },
        },
        {},
        choice('none', 'No task', 'Focus', 'Track time without a task', !linked, pick('Focus')),
        open.map((task) =>
          choice(
            task.id,
            `Focus on ${task.title}`,
            task.title,
            [task.date, listName(task.list)].filter(Boolean).join(' · '),
            task.title === linked,
            pick(task.title),
          ),
        ),
        open.length === 0 &&
          text(q ? 'No matching tasks.' : 'No open tasks.', 15, c.sub, {
            textAlign: 'center',
            marginTop: 24,
          }),
      ),
    )
  }

  function menuSheet(): Node {
    const item = (name: string, label: string, patch: Patch) =>
      press(
        label,
        patch,
        { flexDirection: 'row', alignItems: 'center', height: 52 },
        icon(name, 22, c.sub),
        text(label, 16, c.text, { marginLeft: 16 }),
      )
    return sheet(
      close,
      sheetTitle('Focus', close),
      item('Timer', 'Focus and break duration', durationOpen),
      item('Volume2', 'Focus sounds', { panel: 'focus/sounds' }),
      item('ChartPie', 'Focus statistics', { panel: 'focus/full/stats' }),
      item('Plus', 'Add focus record', recordOpen('focus/record')),
      linked
        ? item('Unlink', 'Unlink task', { ...close, save: { timer: { ...t, label: 'Focus' } } })
        : item('Link', 'Link a task', { panel: 'focus/full/link', fields: { focusSearch: '' } }),
    )
  }

  function durationSheet(): Node {
    const focusMin = wholeMinutes(m.fields.durFocus, 180),
      breakMin = wholeMinutes(m.fields.durBreak, 60)
    const chips = (key: string, values: number[]) =>
      row(
        { marginBottom: 14, flexWrap: 'wrap' },
        values.map((v) => {
          const on = m.fields[key] === String(v)
          return press(
            `${key === 'durFocus' ? 'Focus' : 'Break'} ${v} minutes`,
            { fieldsPatch: { [key]: String(v) } },
            {
              paddingHorizontal: 14,
              height: 34,
              borderRadius: 17,
              marginRight: 8,
              justifyContent: 'center',
              backgroundColor: on ? c.blue : c.dark ? '#2a2a2a' : '#f0f0f0',
            },
            text(`${v} min`, 14, on ? '#ffffff' : c.text),
          )
        }),
      )
    const ok = focusMin !== null && breakMin !== null
    const idleFocus = !active && !t.rest
    const apply: Patch = ok
      ? {
          ...close,
          save: {
            prefs: { ...d.prefs, focusMinutes: focusMin },
            timer: { ...t, breakMinutes: breakMin, duration: idleFocus ? focusMin * 60 : t.duration },
          },
        }
      : {}
    return sheet(
      close,
      sheetTitle('Duration', close),
      field('durFocus', 'Focus minutes (1–180)', { keyboardType: 'number-pad' }),
      chips('durFocus', [15, 25, 45, 60]),
      field('durBreak', 'Break minutes (1–60)', { keyboardType: 'number-pad' }),
      chips('durBreak', [5, 10, 15]),
      active &&
        !t.rest &&
        text(
          'A running session keeps its length. The new focus length applies from the next one.',
          13,
          c.sub,
          { marginBottom: 12 },
        ),
      pill('Save duration', apply, ok, { alignSelf: 'center', width: '100%', opacity: ok ? 1 : 0.5 }),
    )
  }

  function recordSheet(): Node {
    const dismiss: Patch = {
      panel: parentPanel(m.panel) === 'focus' ? '' : parentPanel(m.panel),
      fields: {},
    }
    const record = recordFromFields(m.fields, now, t.label)
    const add: Patch = record
      ? {
          ...dismiss,
          save: { timer: { ...t, history: [...t.history, record].sort((a, b) => a.start - b.start) } },
        }
      : {}
    return sheet(
      dismiss,
      sheetTitle('Add Focus Record', dismiss),
      field('recDate', 'Date (YYYY-MM-DD)'),
      field('recStart', 'Start time (HH:MM, 24h)'),
      field('recMinutes', 'Minutes', { keyboardType: 'number-pad' }),
      field('recLabel', 'Label'),
      !record &&
        text(
          'Enter a finished session: a real date, a start time and 1–1440 minutes, ending before now.',
          13,
          c.sub,
          { marginBottom: 12 },
        ),
      pill('Save record', add, record !== null, {
        alignSelf: 'center',
        width: '100%',
        opacity: record ? 1 : 0.5,
      }),
    )
  }

  const p = m.panel
  if (p === 'focus/full/stats') return stats()
  if (p === 'focus/full/stats/record') return box({ flex: 1 }, stats(), recordSheet())
  if (p.startsWith('focus/full/link')) return linkTask()
  return box(
    { flex: 1, backgroundColor: c.bg },
    main(),
    p === 'focus/menu' && menuSheet(),
    p === 'focus/sounds' &&
      sheet(
        close,
        sheetTitle('Focus sounds', close),
        text('Plays during focus sessions while Checkkit is open.', 14, c.sub, { marginBottom: 12 }),
        soundChoices.map((sound) =>
          press(
            sound,
            { ...close, save: { prefs: { ...d.prefs, focusSound: sound } } },
            { height: 52, flexDirection: 'row', alignItems: 'center' },
            text(sound, 16, c.text, { flex: 1 }),
            (d.prefs.focusSound ?? 'Off') === sound && icon('Check', 20, c.blue),
          ),
        ),
      ),
    p === 'focus/duration' && durationSheet(),
    p === 'focus/record' && recordSheet(),
  )
}
