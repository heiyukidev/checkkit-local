import { describe, expect, it } from 'vitest'
import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { Checkkit } from './app'
import { listMenuBack } from './drawerMenu'
import { fresh, initial } from './initial'
import { listSettings } from './listSettings'
import { blankTask, change, day, type Data } from './model'
import { decodeNotebook } from './notebook'

const now = new Date(2026, 11, 12, 8, 0).getTime()
const notebook = (change: (d: Data) => Data = (d) => d): Data => {
  const data = fresh(now)
  return change({
    ...data,
    onboarded: true,
    tasks: [
      { ...blankTask(now, 'work', day(now)), id: 'w', title: 'Draft memo' },
      { ...blankTask(now + 1, 'work'), id: 'w2', title: 'Send memo' },
      { ...blankTask(now + 2, 'inbox', day(now)), id: 'i', title: 'Call plumber' },
    ],
  })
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
function fire(root: Root, id: string, event = 'press') {
  Locator.fire(root.get(Locator.testId(id)), event)
  return TestHost.settle
}
const has = (root: Root, id: string) => root.query(Locator.testId(id)) !== undefined
type TestNode = TestHost.TestNode
function ids(node: TestNode): string[] {
  if (node._tag !== 'Element') return []
  const id = node.props.testID
  return [...(typeof id === 'string' ? [id] : []), ...node.children.flatMap(ids)]
}
const drawerRows = (root: Root) =>
  ids(root.container).filter((id) => /^(List |Folder )/.test(id) && id !== 'List options')
const hold = (root: Root, label: string) =>
  Effect.gen(function* () {
    yield* fire(root, 'Lists')
    yield* fire(root, 'List ' + label, 'longPress')
  })
const menu = (root: Root) =>
  ['Edit list', 'Pin list', 'Unpin list', 'Delete list'].filter((id) => has(root, id))
/** What app.ts back() should do while the drawer is open: dismiss the menu before the drawer. */
const back = (root: Root) => {
  const m = root.model()!
  root.send(change(listMenuBack(m) ?? { action: 'back' }))
  return TestHost.settle
}

describe('holding a list in the drawer', () => {
  it('offers Edit, Pin and Delete for a regular list over the open drawer', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Work')
        expect(menu(root)).toEqual(['Edit list', 'Pin list', 'Delete list'])
        expect(root.model()!.drawer).toBe(true)
        expect(root.model()!.panel).toBe('')
      }),
    ))

  it('offers only Edit for Today and Inbox', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Today')
        expect(menu(root)).toEqual(['Edit list'])
        yield* fire(root, 'List Inbox', 'longPress')
        expect(menu(root)).toEqual(['Edit list'])
      }),
    ))

  it('edits a regular list in the existing editor', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Work')
        yield* fire(root, 'Edit list')
        const m = root.model()!
        expect([m.panel, m.fields.id, m.drawer]).toEqual(['editList', 'work', false])
        expect(has(root, 'Archive list')).toBe(true)
      }),
    ))

  it('edits Today in its smart list settings and Back returns to the drawer', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Today')
        yield* fire(root, 'Edit list')
        expect(root.model()!.panel).toBe(listSettings)
        expect(root.model()!.fields).toEqual({ view: 'Smart Lists', choice: 'today' })
        expect(has(root, 'Show if not empty')).toBe(true)
        yield* back(root)
        yield* back(root)
        expect(root.model()!.drawer).toBe(true)
        expect(root.model()!.panel).toBe('')
      }),
    ))

  it('dismisses to the drawer on an outside tap without acting on it', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Work')
        yield* fire(root, 'List Personal')
        expect(menu(root)).toEqual([])
        expect(root.model()!.list).not.toBe('personal')
        expect(root.model()!.drawer).toBe(true)
        yield* fire(root, 'List Work', 'longPress')
        yield* fire(root, 'Close lists')
        expect(menu(root)).toEqual([])
        expect(root.model()!.drawer).toBe(true)
        yield* fire(root, 'List Work')
        expect(root.model()!.list).toBe('work')
      }),
    ))

  it('dismisses to the drawer on Back', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Work')
        yield* back(root)
        expect(menu(root)).toEqual([])
        expect(root.model()!.drawer).toBe(true)
        yield* back(root)
        expect(root.model()!.drawer).toBe(false)
      }),
    ))

  it('pins a list first, keeps the rest in order and survives a reload', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Welcome')
        yield* fire(root, 'Pin list')
        expect(root.model()!.drawer).toBe(true)
        expect(drawerRows(root)).toEqual([
          'List Today',
          'List Inbox',
          'List Welcome',
          'List Work',
          'List Personal',
        ])
        const saved = decodeNotebook(JSON.stringify(root.model()!.data))
        expect(saved.prefs.pinnedLists).toEqual(['welcome'])
        yield* fire(root, 'List Welcome', 'longPress')
        expect(menu(root)).toEqual(['Edit list', 'Unpin list', 'Delete list'])
        yield* fire(root, 'Unpin list')
        expect(drawerRows(root).slice(2)).toEqual(['List Work', 'List Personal', 'List Welcome'])
      }),
    ))

  it('keeps a pin when the list is edited and saved', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Personal')
        yield* fire(root, 'Pin list')
        yield* fire(root, 'List Personal', 'longPress')
        yield* fire(root, 'Edit list')
        yield* fire(root, 'Save')
        yield* fire(root, 'Lists')
        expect(drawerRows(root).slice(2)).toEqual(['List Personal', 'List Work', 'List Welcome'])
      }),
    ))

  it('sorts pins inside a folder and leaves the folder in place', () =>
    run(
      notebook((d) => ({
        ...d,
        lists: d.lists.map((l) =>
          l.id === 'work' || l.id === 'personal' ? { ...l, folder: 'Home' } : l,
        ),
      })),
      (root) =>
        Effect.gen(function* () {
          yield* hold(root, 'Personal')
          yield* fire(root, 'Pin list')
          expect(drawerRows(root).slice(2)).toEqual([
            'List Welcome',
            'Folder Home',
            'List Personal',
            'List Work',
          ])
        }),
    ))

  it('asks before Delete, archives the list and keeps its tasks restorable', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Lists')
        yield* fire(root, 'List Work')
        yield* hold(root, 'Work')
        yield* fire(root, 'Delete list')
        expect(has(root, 'Confirm delete list')).toBe(true)
        yield* fire(root, 'Cancel delete list')
        expect(root.model()!.data.lists.find((l) => l.id === 'work')!.archived).toBeFalsy()
        expect(root.model()!.drawer).toBe(true)

        yield* fire(root, 'List Work', 'longPress')
        yield* fire(root, 'Delete list')
        yield* fire(root, 'Confirm delete list')
        const m = root.model()!
        expect(m.data.lists.find((l) => l.id === 'work')!.archived).toBe(true)
        expect(m.data.tasks.filter((t) => t.list === 'work').map((t) => t.id)).toEqual(['w', 'w2'])
        expect(m.list).toBe('inbox')
        expect(m.drawer).toBe(true)
        expect(drawerRows(root)).not.toContain('List Work')

        yield* fire(root, 'Customize lists')
        yield* fire(root, 'Restore Work')
        expect(root.model()!.data.lists.find((l) => l.id === 'work')!.archived).toBe(false)
      }),
    ))

  it('dismisses the delete confirmation with the modal close', () =>
    run(notebook(), (root) =>
      Effect.gen(function* () {
        yield* hold(root, 'Work')
        yield* fire(root, 'Delete list')
        yield* fire(root, 'Dismiss delete list')
        expect(has(root, 'Confirm delete list')).toBe(false)
        expect(root.model()!.drawer).toBe(true)
        expect(root.model()!.data.lists.every((l) => !l.archived)).toBe(true)
      }),
    ))
})
