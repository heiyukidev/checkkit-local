import { tasksInOpenLists, listVisibilityOptions, type Model, type Patch, type Prefs } from './model'
import type { Child, UI } from './ui'

export const smart: Record<string, string> = {
  all: 'All',
  today: 'Today',
  tomorrow: 'Tomorrow',
  week: 'Next 7 Days',
  inbox: 'Inbox',
  notes: 'Notes',
  completed: 'Completed',
  skipped: "Won't Do",
  trash: 'Trash',
  tags: 'Tags',
}
const smartIcons: Record<string, string> = {
  today: 'CalendarDays',
  tomorrow: 'Sunrise',
  week: 'CalendarRange',
  all: 'Layers',
  completed: 'SquareCheck',
  skipped: 'X',
  trash: 'Trash2',
  notes: 'Notebook',
  inbox: 'Inbox',
  tags: 'Tag',
}
export const topLists = ['all', 'today', 'tomorrow', 'week', 'inbox']
export const bottomLists = ['notes', 'completed', 'skipped', 'trash']
export const listSettings = 'tasks/full/lists'
export const manageLists: Patch = { panel: listSettings, drawer: false, fields: {} }
const tabs = ['Lists', 'Smart Lists', 'Tags']

export function visibility(prefs: Prefs, id: string) {
  const saved = prefs.listVisibility?.[id]
  if (saved) return saved
  if (id === 'tags' || id === 'skipped') return 'Show if not empty'
  return id === 'today' || id === 'inbox' || prefs.moreLists ? 'Show' : 'Hide'
}

export function allTags({ data }: Model) {
  return [
    ...new Set([
      ...data.tags,
      ...tasksInOpenLists(data)
        .filter((t) => !t.deleted)
        .flatMap((t) => t.tags),
    ]),
  ]
}

function inboxIcon({ box, c }: UI, color: string) {
  return box(
    {
      width: 17,
      height: 16,
      marginHorizontal: 1,
      borderRadius: 3,
      backgroundColor: color,
      alignItems: 'center',
    },
    box({ marginTop: 2, width: 13, height: 6, backgroundColor: c.card, borderRadius: 1 }),
    box({
      width: 6,
      height: 3,
      backgroundColor: c.card,
      borderBottomLeftRadius: 2,
      borderBottomRightRadius: 2,
    }),
  )
}

export function listIcon(u: UI, key: string, tint: string) {
  const { box, text, icon, m, c } = u
  if (key === 'inbox') return inboxIcon(u, tint)
  if (key === 'completed' || key === 'skipped')
    return box(
      {
        width: 16,
        height: 16,
        borderRadius: 3,
        backgroundColor: tint,
        justifyContent: 'center',
        alignItems: 'center',
      },
      icon(key === 'completed' ? 'Check' : 'X', 12, c.card, { strokeWidth: 3 }),
    )
  if (key === 'today' || key === 'week')
    return box(
      { width: 19, height: 20, alignItems: 'center', justifyContent: 'center' },
      icon('Calendar', 19, tint, { fill: tint, strokeWidth: 2.4 }),
      box(
        { position: 'absolute', top: 6 },
        text(key === 'today' ? String(new Date(m.now).getDate()) : '7', 9, c.card, {
          fontWeight: '700',
        }),
      ),
    )
  return icon(smartIcons[key] ?? 'Hash', 20, tint, { strokeWidth: 2 })
}

export function listManager(u: UI) {
  const { m, c, el, box, row, press, text, icon, button, scroll } = u
  const { prefs, lists, filters } = m.data
  const tab = m.fields.view || 'Lists'
  const id = m.fields.choice
  const dismiss = { fieldsPatch: { choice: '' } }
  const edit = (listId: string): Patch => ({ panel: 'editList', fields: { id: listId } })
  const tint = c.dark ? '#b2b6bd' : c.sub
  const card = (children: Child[]) =>
    children.length > 0 &&
    box(
      {
        backgroundColor: c.card,
        marginHorizontal: 16,
        marginTop: 16,
        paddingTop: tab === 'Lists' ? 3 : 0,
        paddingBottom: tab === 'Lists' ? 4 : 0,
        borderRadius: 15,
      },
      children,
    )
  const entry = (
    label: string,
    lead: Child,
    patch: Patch,
    value?: string,
    color = c.text,
    accessibilityLabel = label,
  ) =>
    press(
      accessibilityLabel,
      patch,
      {
        height: 50,
        paddingLeft: 18,
        paddingRight: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14.5,
      },
      box({ width: 20, alignItems: 'center' }, lead),
      text(label, 16, color, { flex: 1 }, { numberOfLines: 1 }),
      value &&
        row(
          { gap: 5 },
          text(value, 14, value === 'Show' ? c.blue : c.muted),
          icon('ChevronRight', 15, c.sub),
        ),
    )
  const option = (key: string) =>
    entry(
      smart[key],
      listIcon(u, key, tint),
      { fieldsPatch: { choice: key } },
      visibility(prefs, key),
      c.text,
      key === 'tags' ? 'Tags visibility' : smart[key],
    )
  const listRows = (archived: boolean) =>
    lists
      .filter((l) => !!l.archived === archived)
      .map((l) =>
        entry(
          archived ? 'Restore ' + l.name : l.name,
          l.icon ? text(l.icon, 16) : inboxIcon(u, tint),
          archived
            ? { save: { lists: lists.map((x) => (x === l ? { ...l, archived: false } : x)) } }
            : edit(l.id),
        ),
      )
  const back = { ...u.close, drawer: true }
  const choices = id === 'all' ? (['Show', 'Hide'] as const) : listVisibilityOptions
  const open = (label: string): Patch => ({ fields: { view: label } })
  const at = tabs.indexOf(tab)
  const neighbor = (step: number): Patch | undefined => {
    const label: string | undefined = tabs[at + step]
    return id || at < 0 || !label ? undefined : open(label)
  }
  return box(
    { flex: 1, backgroundColor: c.bg },
    row(
      { height: 56, paddingLeft: 4, gap: 11 },
      button('ArrowLeft', 'Back to lists', back),
      tabs.map((label) =>
        press(
          label,
          open(label),
          { height: 56, justifyContent: 'center', paddingHorizontal: 6 },
          text(label, 18, tab === label ? c.text : c.dark ? '#676767' : c.muted, { fontWeight: '700' }),
          tab === label &&
            box({
              position: 'absolute',
              bottom: 6,
              left: 6,
              right: 6,
              height: 3,
              borderRadius: 2,
              backgroundColor: c.blue,
            }),
        ),
      ),
    ),
    el(
      'view',
      { style: { flex: 1, marginTop: -6 }, pageSwipe: true },
      { swipeLeft: neighbor(1), swipeRight: neighbor(-1) },
      scroll(
        tab === 'Lists'
          ? [card(listRows(false)), card(listRows(true))]
          : tab === 'Tags'
            ? [
                card([option('tags')]),
                card([
                  entry(
                    'Add Tag',
                    icon('Plus', 20, c.blue),
                    { panel: 'tag', fields: {} },
                    undefined,
                    c.blue,
                  ),
                  ...allTags(m).map((tag) => entry(tag, icon('Tag', 20, c.sub), edit('#' + tag))),
                ]),
              ]
            : [
                card(['all', 'today', 'tomorrow', 'week', 'notes', 'inbox', 'tags'].map(option)),
                card(['completed', 'skipped', 'trash'].map(option)),
                text('Filters', 16, c.muted, { marginTop: 20, marginLeft: 32, marginBottom: -6 }),
                card([
                  entry(
                    'Add Filter',
                    icon('Plus', 20, c.blue),
                    { panel: 'filter', fields: {} },
                    undefined,
                    c.blue,
                  ),
                  ...(filters ?? []).map((f) => entry(f.name, icon('Filter', 20, c.sub), edit(f.id))),
                ]),
              ],
      ),
    ),
    id &&
      el(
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
          press('Dismiss visibility', dismiss, {
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
          }),
          box(
            {
              marginHorizontal: 30,
              marginBottom: 12,
              paddingHorizontal: 24,
              paddingVertical: 20,
              borderRadius: 21,
              backgroundColor: c.dark ? '#242424' : c.card,
            },
            text(smart[id], 17, c.text, { fontWeight: '600', marginBottom: 10 }),
            choices.map((choice) =>
              press(
                choice,
                {
                  ...dismiss,
                  save: {
                    prefs: { ...prefs, listVisibility: { ...prefs.listVisibility, [id]: choice } },
                  },
                },
                { height: 48, flexDirection: 'row', alignItems: 'center', gap: 9 },
                box(
                  {
                    width: 19,
                    height: 19,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: visibility(prefs, id) === choice ? c.blue : c.sub,
                    justifyContent: 'center',
                    alignItems: 'center',
                  },
                  visibility(prefs, id) === choice &&
                    box({ width: 12, height: 12, borderRadius: 6, backgroundColor: c.blue }),
                ),
                text(choice, 16),
              ),
            ),
            press(
              'Cancel',
              dismiss,
              { alignSelf: 'flex-end', paddingTop: 20, paddingBottom: 4 },
              text('Cancel', 16, c.blue, { fontWeight: '600' }),
            ),
          ),
        ),
      ),
  )
}
