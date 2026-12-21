import { Schema } from 'effect'
import { Component } from 'effect/ui'
import { change, day, type Model, type Patch, type Data, type Tab } from './model'
import { initial, fresh } from './initial'
import { ui, type UI, type Node } from './ui'
import { listSettings } from './listSettings'
import { drawer, tasks } from './tasks'
import { listMenuBack, withoutListMenu } from './drawerMenu'
import { selecting, selectionBack } from './taskSelection'
import { focus, advanceTimer } from './focus'
import { calendar, matrix, countdown } from './calendar'
import { habits } from './habits'
import { settings, onboarding, recovery, tabInfo } from './settings'
import { editor } from './editor'
import { openShortcut } from './shortcuts'
import { reminderAction } from './reminders'
import { dictationEnabled } from './dictation'
import { isTabMenu, tabMenus, tasksShortcuts } from './tabShortcuts'
import { calendarShortcuts } from './calendarShortcuts'
const screens: Record<Tab, (u: UI) => Node> = {
  tasks,
  calendar,
  focus,
  habits,
  settings,
  matrix,
  countdown,
}
function bar(u: UI) {
  const { m, row, el, icon, box, c } = u
  return row(
    { height: 58, backgroundColor: c.bg },
    m.data.prefs.tabs.map((tab) => {
      const { label, icon: name } = tabInfo[tab]
      const color = m.tab === tab ? c.blue : c.dark ? '#494949' : '#aaaaaa'
      const patch: Patch = { tab, panel: '', drawer: false, fields: {}, date: day(m.now), editor: null }
      const glyph = () => {
        const dot = box({
          width: 9,
          height: 9,
          borderRadius: 5,
          backgroundColor: tab === 'focus' ? color : c.bg,
        })
        if (tab === 'focus')
          return box(
            {
              width: 25,
              height: 25,
              borderWidth: 3,
              borderColor: color,
              borderRadius: 13,
              alignItems: 'center',
              justifyContent: 'center',
            },
            dot,
          )
        if (tab === 'tasks')
          return box(
            {
              width: 23,
              height: 23,
              borderRadius: 5,
              backgroundColor: color,
              justifyContent: 'center',
              alignItems: 'center',
            },
            icon('Check', 18, c.bg, { strokeWidth: 2.4, style: { transform: [{ rotate: '-14deg' }] } }),
          )
        if (tab === 'calendar')
          return box(
            { width: 23, height: 22, borderRadius: 5, backgroundColor: color, marginTop: 1 },
            box(
              { position: 'absolute', top: 7, alignSelf: 'center' },
              u.text(String(new Date(m.now).getDate()), 10, c.bg, { fontWeight: '700' }),
            ),
            box({ width: 15, height: 1.6, marginTop: 6, marginLeft: 4, backgroundColor: c.bg }),
            [5, 15].map((left) =>
              box({
                position: 'absolute',
                top: -2,
                left,
                width: 3,
                height: 5,
                borderRadius: 2,
                backgroundColor: color,
              }),
            ),
          )
        if (tab === 'settings')
          return box(
            { alignItems: 'center', justifyContent: 'center' },
            icon('Hexagon', 27, color, { fill: color }),
            box({ position: 'absolute' }, dot),
          )
        if (tab === 'habits')
          return box(
            {
              width: 24,
              height: 23,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 12,
              backgroundColor: color,
            },
            box({
              position: 'absolute',
              bottom: -1,
              width: 12,
              height: 12,
              transform: [{ rotate: '45deg' }],
              borderRadius: 3,
              backgroundColor: color,
            }),
            box({
              width: 5,
              height: 7,
              borderLeftWidth: 2,
              borderBottomWidth: 2,
              borderColor: c.bg,
              marginBottom: 4,
              marginLeft: 3,
            }),
          )
        return icon(name, 26, color)
      }
      // A hold opens the tab's shortcut menu over whatever screen is showing.
      const menu = tabMenus[tab]
      const holdable = !!menu && (!m.panel || isTabMenu(m.panel))
      return el(
        'press',
        {
          accessibilityRole: 'button',
          accessibilityLabel: label + ' tab',
          accessibilityHint: holdable ? 'Hold for shortcuts' : undefined,
          testID: label + ' tab',
          style: { flex: 1, height: 58, alignItems: 'center', justifyContent: 'center' },
        },
        { press: patch, longPress: holdable ? { panel: menu } : undefined },
        glyph(),
      )
    }),
  )
}
export function render(u: UI) {
  const { m, c, el, press, text } = u
  const onboarded = m.data.onboarded
  const canPull = onboarded && m.tab === 'tasks' && !m.panel && !m.editor && !m.busy && !m.recovery
  return el(
    'view',
    {
      className: 'flex-1',
      style: { backgroundColor: c.bg },
      drawerOpen: m.drawer,
      scrim: c.dark ? '#1a1a1aed' : '#0006',
    },
    {
      swipeRight: canPull ? { drawer: true, fields: withoutListMenu(m.fields) } : undefined,
      swipeLeft: { drawer: false, fields: withoutListMenu(m.fields) },
    },
    m.recovery
      ? recovery(u)
      : onboarded
        ? // A tab menu floats over the screen, which keeps showing as if no panel were open.
          screens[m.tab](isTabMenu(m.panel) ? { ...u, m: { ...m, panel: '' } } : u)
        : onboarding(u),
    !m.recovery && onboarded && !selecting(m) && !m.panel.includes('/full/') && bar(u),
    !m.recovery && onboarded && m.panel === 'tab/tasks' && tasksShortcuts(u),
    !m.recovery && onboarded && m.panel === 'tab/calendar' && calendarShortcuts(u),
    m.editor && editor(u),
    m.undo &&
      !m.panel &&
      !m.editor &&
      (m.tab === 'tasks' || m.tab === 'calendar') &&
      press(
        'Undo',
        { save: { tasks: m.undo.tasks }, undo: undefined },
        {
          position: 'absolute',
          bottom: 74,
          left: 16,
          width: 48,
          height: 48,
          borderRadius: 24,
          backgroundColor: '#ffb500',
          justifyContent: 'center',
          alignItems: 'center',
        },
        u.icon('Undo2', 25, 'white'),
      ),
    !!m.busy &&
      u.box(
        {
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          right: 0,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: '#000a',
        },
        text(m.busy, 18, 'white'),
      ),
    !!m.error &&
      press(
        'Dismiss error',
        { error: '' },
        {
          position: 'absolute',
          bottom: m.panel.includes('/full/') ? 16 : 78,
          left: 12,
          right: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 15,
          borderRadius: 12,
          backgroundColor: '#ae343d',
        },
        text(m.error, 15, 'white', { flex: 1 }),
        u.icon('X', 19, 'white'),
      ),
    m.drawer && drawer(u),
  )
}
export function back(m: Model): Patch | null {
  if (m.busy) return null
  if (m.drawer) return listMenuBack(m) ?? { drawer: false }
  if (selecting(m)) return selectionBack(m)
  if (isTabMenu(m.panel)) return { panel: '' }
  if (m.panel === listSettings)
    return m.fields.choice
      ? { fields: { view: m.fields.view } }
      : { panel: '', drawer: true, fields: {} }
  if (!m.data.onboarded && Number(m.fields.onboardStep) > 0)
    return { fields: { ...m.fields, onboardStep: String(Number(m.fields.onboardStep) - 1) } }
  if (m.panel) return { panel: '', fields: {} }
  if (m.editor) return { editor: null, fields: {}, quick: false }
  if (m.tab !== 'tasks') return { tab: 'tasks' }
  return null
}
// Menu targets and navigation state are safe to discard when opening a reminder.
const navigationFields = new Set(['id', 'back', 'month', 'week', 'category', 'view', 'confirm'])
function hasFormDraft({ panel, fields }: Model) {
  if (!panel) return false
  // Clearing an existing value (such as a list folder) is an edit too.
  const editing = panel === 'editList' || (panel === 'countdown/edit' && !!fields.id)
  return Object.entries(fields).some(
    ([key, value]) => !navigationFields.has(key) && (editing || value.trim() !== ''),
  )
}
export function applyPatch(m: Model, { reminder, ...p }: Patch): Model {
  let next = applyChange(m, p)
  // Responses belong to the notebook that received them, never a restored copy.
  if (p.data || p.action === 'erase') return { ...next, pendingReminders: undefined }
  if (!reminder && !m.pendingReminders?.length) return next
  const responses = [...(m.pendingReminders ?? [])]
  if (reminder) responses.push(reminder)
  if (next.busy || next.recovery) return { ...next, pendingReminders: responses }
  const waiting = []
  for (const event of responses) {
    const { id, when, action, received } = event
    const patch = reminderAction(next.data, id, when, action, received)
    if (!patch) continue
    if (patch.editor && (next.editor || hasFormDraft(next))) {
      if (next.quick || next.editor?.id !== id) waiting.push(event)
      continue
    }
    // A detail editor writes the entire task on its next edit. Keep its saved fields current.
    if (patch.save?.tasks && next.editor?.id === id && !next.quick)
      patch.editor = patch.save.tasks.find((t) => t.id === id)
    next = applyChange(next, patch)
  }
  return { ...next, pendingReminders: waiting.length ? waiting : undefined }
}
function applyChange(m: Model, p: Patch): Model {
  if (p.shortcut) return { ...m, ...openShortcut(m, p.shortcut) }
  if (p.speechResult) {
    if (!dictationEnabled || m.speech?.status !== 'listening' || !m.editor || !m.quick) return m
    const result = p.speechResult
    if ('transcript' in result && result.transcript.trim())
      return { ...m, speech: undefined, editor: { ...m.editor, title: result.transcript.trim() } }
    const code = 'code' in result ? result.code : 'E_SPEECH'
    if (code === 'E_CANCELLED') return { ...m, speech: undefined }
    const message =
      code === 'E_UNAVAILABLE'
        ? 'On-device speech is unavailable for this language. Type your task instead.'
        : code === 'E_PERMISSION'
          ? 'Allow microphone and speech access in Settings or type your task.'
          : 'No speech recognized. Try again or type your task.'
    return { ...m, speech: { status: 'error', message } }
  }
  if (p.action === 'erase')
    return {
      ...initial(fresh(m.now), m.now),
      updates: m.updates,
      reminderAccess: m.reminderAccess,
      width: m.width,
      height: m.height,
      dark: m.dark,
    }
  if (p.action === 'back') return { ...m, ...back(m), speech: undefined }
  const { save, fieldsPatch, action, file, ...changes } = p
  let data = save ? { ...m.data, ...save } : (p.data ?? m.data)
  if (action === 'tick') {
    const timer = advanceTimer(data.timer, p.now ?? m.now)
    if (timer !== data.timer) data = { ...data, timer }
  }
  const next = { ...m, ...changes, data }
  if (
    !dictationEnabled ||
    next.panel ||
    !next.quick ||
    !next.editor ||
    next.editor.title !== m.editor?.title
  )
    next.speech = undefined
  if (
    m.undo &&
    (next.now >= m.undo.expires ||
      next.tab !== m.tab ||
      next.list !== m.list ||
      (data.tasks !== m.data.tasks && !p.undo))
  )
    next.undo = undefined
  if (p.undo) next.undo = { ...p.undo, expires: m.now + 5000 }
  if (fieldsPatch) next.fields = { ...next.fields, ...fieldsPatch }
  if (save?.prefs && !data.prefs.tabs.includes(next.tab)) next.tab = 'settings'
  if (!m.data.onboarded && data.onboarded) {
    next.panel = ''
    next.fields = {}
    next.tab = 'tasks'
    if (m.pendingShortcut) return { ...next, ...openShortcut(next, m.pendingShortcut) }
  }
  return next
}
export type Output = {
  speech?: 'listen' | 'cancel'
  data: Data
  action?: Patch['action']
  file?: string
  draft?: Model['editor']
}
const record = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object'
const model = Schema.declare<Model>(
  (x): x is Model => record(x) && record(x.data) && x.data.version === 1 && typeof x.now === 'number',
)
export const Checkkit = Component.define({
  name: 'Checkkit',
  props: Schema.Struct({
    initial: model,
    clock: Schema.optionalKey(
      Schema.declare<() => number>((x): x is () => number => typeof x === 'function'),
    ),
  }),
  model,
  message: Schema.Struct({
    _tag: Schema.Literal('Change'),
    patch: Schema.declare<Patch>((x): x is Patch => record(x)),
  }),
  events: Schema.declare<Output>((x): x is Output => record(x) && record(x.data)),
}).make({
  init: ($) => $.props.initial,
  update: ($, msg) => {
    // Idle screens can be several seconds behind the clock when the user taps.
    const current = msg.patch.undo && $.props.clock ? { ...$.model, now: $.props.clock() } : $.model
    const next = applyPatch(current, msg.patch)
    if (msg.patch.data) return next
    const { action, file } = msg.patch
    const listening = next.speech?.status === 'listening'
    const speech =
      !dictationEnabled ||
      listening === ($.model.speech?.status === 'listening') ||
      msg.patch.speechResult
        ? undefined
        : listening
          ? 'listen'
          : 'cancel'
    const dirty = next.data !== $.model.data
    const leftEditor =
      $.model.editor &&
      (!next.editor || next.editor.id !== $.model.editor.id || next.quick !== $.model.quick)
    const flush = !dirty && leftEditor && !$.model.quick
    const discard = !dirty && leftEditor && $.model.editor?.attachments?.length
    if (speech && !dirty && !flush && !discard) return $.set(next).emit({ data: next.data, speech })
    return dirty ||
      flush ||
      discard ||
      action === 'toggleUpdates' ||
      action === 'export' ||
      action === 'import' ||
      action === 'raw' ||
      action === 'notify' ||
      action === 'notificationSettings' ||
      action === 'exactAlarms' ||
      action === 'testReminder' ||
      action === 'attach' ||
      action === 'preview'
      ? $.set(next).emit({
          data: next.data,
          speech,
          action: flush
            ? 'flush'
            : discard
              ? 'prune'
              : msg.patch.reminder && dirty
                ? 'reminder'
                : action,
          file,
          draft: next.editor,
        })
      : next
  },
  view: (h, m) => render(ui(h, m)),
})
