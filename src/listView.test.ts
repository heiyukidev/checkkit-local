import { describe, expect, it } from 'vitest'
import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { Checkkit } from './app'
import { readBackup, writeBackup, type BackupFiles, type RestoreFiles } from './backup'
import { fresh, initial } from './initial'
import { listView, withListView } from './listView'
import { blankTask, change, day, type Data } from './model'
import { decodeNotebook } from './notebook'

const now = new Date(2026, 11, 12, 8, 0).getTime()
const notebook = (prefs: Partial<Data['prefs']> = {}): Data => {
  const data = fresh(now)
  return {
    ...data,
    onboarded: true,
    tasks: [
      { ...blankTask(now, 'work', day(now)), id: 'w', title: 'Draft memo', priority: 1 },
      { ...blankTask(now + 1, 'inbox', day(now)), id: 'i', title: 'Call plumber', priority: 3 },
    ],
    prefs: { ...data.prefs, ...prefs },
  }
}
const open = (data: Data) => TestHost.mount(Checkkit, { initial: initial(data, now) })
type Root = Effect.Success<ReturnType<typeof open>>
function run(data: Data, test: (root: Root) => typeof TestHost.settle) {
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* test(yield* open(data))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
}
function fire(root: Root, id: string, event = 'press', value?: string) {
  Locator.fire(root.get(Locator.testId(id)), event, value)
  return TestHost.settle
}
const has = (root: Root, id: string) => root.query(Locator.testId(id)) !== undefined
function goTo(root: Root, label: string) {
  return Effect.gen(function* () {
    yield* fire(root, 'Lists')
    yield* fire(root, 'List ' + label)
  })
}
function choose(root: Root, menu: string, option: string) {
  return Effect.gen(function* () {
    yield* fire(root, 'List options')
    yield* fire(root, menu)
    yield* fire(root, option)
  })
}
type TestNode = TestHost.TestNode
type TestElement = TestHost.TestElement
const view = (root: Root, id: string) => listView(root.model()!.data, id)
function elements(node: TestNode): TestElement[] {
  return node._tag === 'Element' ? [node, ...node.children.flatMap(elements)] : []
}
/** What the task screen draws: a horizontal board for Kanban, and the page color. */
function screen(root: Root) {
  const all = elements(root.container)
  const page = all.find((e) => e.props.testID === 'Task page')
  return {
    kanban: all.some((e) => e.tag === 'scroll' && e.props.horizontal === true),
    background: (page?.props.style as { backgroundColor?: string } | undefined)?.backgroundColor,
  }
}
const relaunch = (data: Data) => decodeNotebook(JSON.stringify(data))

describe('each list keeps its own view, background, grouping and sort', () => {
  it('switching Welcome to Kanban leaves Inbox as a list, and switching Inbox leaves Welcome', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* choose(root, 'View', 'Kanban')
        expect(view(root, 'welcome').view).toBe('kanban')
        expect(screen(root).kanban).toBe(true)
        yield* goTo(root, 'Inbox')
        expect(view(root, 'inbox').view).toBe('list')
        expect(screen(root).kanban).toBe(false)
        yield* choose(root, 'View', 'Kanban')
        yield* choose(root, 'View', 'List')
        expect(view(root, 'inbox').view).toBe('list')
        expect(view(root, 'welcome').view).toBe('kanban')
        yield* goTo(root, 'Welcome')
        expect(screen(root).kanban).toBe(true)
      }),
    ))

  it('a background chosen for Work does not color Welcome', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        const plain = screen(root).background
        yield* goTo(root, 'Work')
        yield* choose(root, 'Background', 'Background 1')
        expect(view(root, 'work').background).toBe('#112032')
        expect(screen(root).background).toBe('#112032')
        yield* goTo(root, 'Welcome')
        expect(view(root, 'welcome').background).toBeNull()
        expect(screen(root).background).toBe(plain)
      }),
    ))

  it('sort and grouping apply to the list where they were chosen', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* goTo(root, 'Today')
        yield* choose(root, 'Group & Sort', 'Group by priority')
        expect(view(root, 'today').group).toBe('priority')
        expect(root.text()).toContain('High Priority')
        yield* fire(root, 'List options')
        yield* fire(root, 'Group & Sort')
        for (const [label, selected] of [
          ['Group by priority', true],
          ['Sort by priority', false],
        ] as const) {
          const option = root.get(Locator.testId(label))
          expect(option._tag === 'Element' && option.props.accessibilityState).toEqual({ selected })
        }
        yield* fire(root, 'Sort by priority')
        expect(view(root, 'today')).toMatchObject({ group: 'priority', sort: 'priority' })
        yield* goTo(root, 'Work')
        expect(view(root, 'work')).toMatchObject({ group: 'default', sort: 'default' })
        expect(root.text()).not.toContain('Low Priority')
      }),
    ))

  it('offers grouping by list only where tasks come from several lists', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* goTo(root, 'Work')
        yield* fire(root, 'List options')
        yield* fire(root, 'Group & Sort')
        expect(has(root, 'Group by list')).toBe(false)
        yield* fire(root, 'Dismiss')
        root.send(change({ list: 'all' }))
        yield* TestHost.settle
        yield* choose(root, 'Group & Sort', 'Group by list')
        expect(view(root, 'all').group).toBe('list')
        expect(root.text()).toContain('Work')
      }),
    ))

  it('offers no background in Completed, Won’t Do or Trash, as TickTick does', () =>
    run(notebook({ background: '#261b26' }), (root) =>
      Effect.gen(function* () {
        for (const id of ['completed', 'skipped', 'trash']) {
          root.send(change({ list: id }))
          yield* TestHost.settle
          yield* fire(root, 'List options')
          expect(has(root, 'View')).toBe(true)
          expect(has(root, 'Background')).toBe(false)
          expect(view(root, id).background).toBeNull()
          yield* fire(root, 'Dismiss')
        }
      }),
    ))
})

describe('View Type in Edit List', () => {
  it('applies to Work on Save and is dropped when the sheet is dismissed', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* goTo(root, 'Work')
        yield* fire(root, 'List options')
        yield* fire(root, 'Edit')
        expect(root.text()).toContain('View Type')
        yield* fire(root, 'View type Kanban')
        yield* fire(root, 'Dismiss')
        expect(view(root, 'work').view).toBe('list')
        yield* fire(root, 'List options')
        yield* fire(root, 'Edit')
        yield* fire(root, 'View type Kanban')
        yield* fire(root, 'Save')
        expect(view(root, 'work').view).toBe('kanban')
        expect(root.model()!.data.lists.find((l) => l.id === 'work')?.name).toBe('Work')
        expect(view(root, 'welcome').view).toBe('list')
        expect(screen(root).kanban).toBe(true)
      }),
    ))

  it('is offered for Inbox, which keeps its name and stays out of folders and archive', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* goTo(root, 'Inbox')
        yield* fire(root, 'List options')
        yield* fire(root, 'Edit')
        expect(root.text()).toContain('Edit List')
        expect(has(root, 'Name')).toBe(false)
        expect(has(root, 'Folder')).toBe(false)
        expect(has(root, 'Archive list')).toBe(false)
        yield* fire(root, 'View type Kanban')
        yield* fire(root, 'Save')
        expect(view(root, 'inbox').view).toBe('kanban')
        expect(view(root, 'welcome').view).toBe('list')
        const inbox = root.model()!.data.lists.find((l) => l.id === 'inbox')!
        expect(inbox.name).toBe('Inbox')
        expect(inbox.archived).toBeFalsy()
        expect(root.model()!.list).toBe('inbox')
      }),
    ))

  it('opens the same sheet from a long press on Inbox in the drawer', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Lists')
        yield* fire(root, 'List Inbox', 'longPress')
        yield* fire(root, 'Edit list')
        expect(has(root, 'View type List')).toBe(true)
      }),
    ))

  it('sets the view of a new list when it is created', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Lists')
        yield* fire(root, 'Add list or tag')
        yield* fire(root, 'List')
        yield* fire(root, 'Name', 'change', 'Garden')
        yield* fire(root, 'View type Kanban')
        yield* fire(root, 'Save')
        const garden = root.model()!.data.lists.at(-1)!
        expect(garden.name).toBe('Garden')
        expect(view(root, garden.id).view).toBe('kanban')
        expect(view(root, 'inbox').view).toBe('list')
      }),
    ))
})

describe('stored per-list views', () => {
  const chosen = () => {
    let prefs = notebook().prefs
    prefs = withListView(prefs, 'welcome', { view: 'kanban' })
    prefs = withListView(prefs, 'work', { background: '#152724', sort: 'title' })
    prefs = withListView(prefs, 'today', { group: 'list', sort: 'date' })
    prefs = withListView(prefs, '#travel', { view: 'kanban', group: 'priority' })
    return { ...notebook(), prefs }
  }
  const expected = {
    welcome: { view: 'kanban', background: null, group: 'default', sort: 'default' },
    work: { view: 'list', background: '#152724', group: 'default', sort: 'title' },
    today: { view: 'list', background: null, group: 'list', sort: 'date' },
    '#travel': { view: 'kanban', background: null, group: 'priority', sort: 'default' },
    inbox: { view: 'list', background: null, group: 'default', sort: 'default' },
  }

  it('come back after a relaunch and show on the reopened screen', () => {
    const data = relaunch(chosen())
    for (const [id, v] of Object.entries(expected)) expect(listView(data, id)).toEqual(v)
    return run(data, (root) =>
      Effect.gen(function* () {
        expect(screen(root).kanban).toBe(true)
        yield* goTo(root, 'Work')
        expect(screen(root).kanban).toBe(false)
        expect(screen(root).background).toBe('#152724')
      }),
    )
  })

  it('come back from a backup', () => {
    const parts: Uint8Array[] = []
    const none: BackupFiles = { open: () => Effect.succeed(null) }
    Effect.runSync(
      writeBackup(chosen(), { write: (b) => Effect.sync(() => void parts.push(b.slice())) }, none),
    )
    const file = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    parts.reduce((at, p) => (file.set(p, at), at + p.length), 0)
    let at = 0
    const source = {
      read: (n: number) => Effect.sync(() => file.slice(at, (at += n))),
    }
    const target: RestoreFiles = {
      uuid: () => crypto.randomUUID(),
      create: () => Effect.die('no attachments'),
      remove: () => Effect.void,
    }
    const data = Effect.runSync(readBackup(source, target))
    for (const [id, v] of Object.entries(expected)) expect(listView(data, id)).toEqual(v)
    expect(data.prefs.listViews).toEqual(chosen().prefs.listViews)
  })

  it('leave every other preference as it was', () => {
    const before = notebook({
      listVisibility: { tomorrow: 'Hide' },
      details: true,
      theme: 'light',
    }).prefs
    const after = withListView(before, 'work', { view: 'kanban' })
    const { listViews, ...rest } = after
    expect(rest).toEqual(before)
    expect(listViews).toEqual({ work: { board: true } })
    expect(withListView(after, 'work', { sort: 'title' }).listViews).toEqual({
      work: { board: true, sort: 'title' },
    })
  })

  it('fall back to the defaults when a stored value is unreadable', () => {
    const data = notebook({
      listViews: { welcome: 'kanban', inbox: { board: 'yes', group: 'bogus', background: 4 } },
    })
    const loaded = relaunch(data)
    expect(listView(loaded, 'welcome')).toEqual(expected.inbox)
    expect(listView(loaded, 'inbox')).toEqual(expected.inbox)
    expect(listView(notebook({ listViews: 'oops' }), 'inbox')).toEqual(expected.inbox)
  })
})

describe('a notebook written before per-list views', () => {
  const old = () => notebook({ board: true, background: '#20212e', sort: 'title', group: 'priority' })

  it('keeps its view, background, grouping and sort on every list', () => {
    const data = relaunch(old())
    for (const id of ['welcome', 'inbox', 'work', 'today', 'all'])
      expect(listView(data, id)).toEqual({
        view: 'kanban',
        background: '#20212e',
        group: 'priority',
        sort: 'title',
      })
    expect(listView(data, 'trash').background).toBeNull()
  })

  it('changes one list without touching the others or the stored global choice', () =>
    run(relaunch(old()), (root) =>
      Effect.gen(function* () {
        yield* choose(root, 'View', 'List')
        yield* choose(root, 'Background', 'Background 0')
        expect(view(root, 'welcome')).toMatchObject({ view: 'list', background: null })
        expect(view(root, 'inbox')).toMatchObject({ view: 'kanban', background: '#20212e' })
        const { prefs } = root.model()!.data
        expect(prefs).toMatchObject({
          board: true,
          background: '#20212e',
          sort: 'title',
          group: 'priority',
        })
      }),
    ))

  it('does not group a list by list even when the old global choice did', () => {
    const data = relaunch(notebook({ group: 'list' }))
    expect(listView(data, 'work').group).toBe('default')
    expect(listView(data, 'today').group).toBe('list')
  })
})

it('keeps old global choices on existing lists only, including after another reload', () =>
  run(
    relaunch(notebook({ board: true, background: '#112032', group: 'date', sort: 'title' })),
    (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Lists')
        yield* fire(root, 'Add list or tag')
        yield* fire(root, 'List')
        yield* fire(root, 'Name', 'change', 'Drawings')
        yield* fire(root, 'Save')
        const data = relaunch(root.model()!.data)
        const drawings = data.lists.at(-1)!
        expect(listView(data, 'welcome').view).toBe('kanban')
        expect(listView(data, drawings.id)).toEqual({
          view: 'list',
          background: null,
          group: 'default',
          sort: 'default',
        })
        expect(listView(data, '#new').view).toBe('list')
      }),
  ))
