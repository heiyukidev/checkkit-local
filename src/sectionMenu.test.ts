import { Effect } from 'effect'
import { Locator, TestHost } from 'effect/ui/testing'
import { describe, expect, it } from 'vitest'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { withListView } from './listView'
import { blankTask, day, type Data, type Model, type Task } from './model'
import { sectionMenu } from './sectionMenu'

const now = new Date(2026, 11, 13, 8).getTime()
const filed = (n: number, title: string, section: string, extra: Partial<Task> = {}): Task => ({
  ...blankTask(now + n, 'work'),
  title,
  section,
  ...extra,
})
const lilies = filed(1, 'Water lilies', 'Garden')
const bulbs = filed(2, 'Plant bulbs', 'Garden', { parent: lilies.id })
// A subtask filed elsewhere still travels with its parent's branch.
const seeds = filed(3, 'Sort seeds', 'Errands', { parent: bulbs.id })
const raked = filed(4, 'Rake leaves', 'Garden', { completed: now - 1000 })
const trashed = filed(5, 'Old hose', 'Garden', { parent: bulbs.id, deleted: now - 5000 })
const bread = filed(6, 'Buy bread', 'Errands')
const loose = filed(7, 'Call mum', '')
function notebook(change: (d: Data) => void = () => {}) {
  const d = fresh(now)
  d.onboarded = true
  d.prefs = { ...d.prefs, showCompleted: true }
  d.lists = d.lists.map((l) => (l.id === 'work' ? { ...l, sections: ['Errands', 'Garden'] } : l))
  d.tasks = [lilies, bulbs, seeds, raked, trashed, bread, loose]
  change(d)
  return d
}
const mount = (data: Data, model: Partial<Model>) =>
  TestHost.mount(Checkkit, { initial: { ...initial(data, now), list: 'work', ...model } })
type Root = Effect.Success<ReturnType<typeof mount>>
const fire = (root: Root, id: string, event: 'press' | 'longPress' = 'press') => {
  Locator.fire(root.get(Locator.testId(id)), event)
  return TestHost.settle
}
const type = (root: Root, id: string, value: string) => {
  Locator.fire(root.get(Locator.testId(id)), 'change', value)
  return TestHost.settle
}
const model = (root: Root) => root.model()!
const work = (root: Root) => model(root).data.lists.find((l) => l.id === 'work')!
const task = (root: Root, id: string) => model(root).data.tasks.find((t) => t.id === id)!
const test = <E>(
  body: (root: Root) => Effect.Effect<void, E, Effect.Services<typeof TestHost.settle>>,
  data = notebook(),
  start: Partial<Model> = {},
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* body(yield* mount(data, start))
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
const holdable = (root: Root, key: string) => {
  try {
    Locator.fire(root.get(Locator.testId('Toggle ' + key)), 'longPress')
  } catch {
    // A header without a hold handler has nothing to fire.
  }
  return TestHost.settle.pipe(Effect.map(() => model(root).panel === sectionMenu.panel))
}

describe('section header hold', () => {
  it('opens a 203 by 343 menu of seven 46pt rows near the held section', () =>
    test((root) =>
      Effect.gen(function* () {
        const header = root.get(Locator.testId('Toggle Garden'))
        // A hold over the title or count must use the whole row as its touch target.
        expect(header.children?.map((node) => node.props?.pointerEvents)).toEqual(['none'])
        yield* fire(root, 'Toggle Garden', 'longPress')
        expect(model(root).panel).toBe('sectionMenu')
        expect(model(root).fields.section).toBe('Garden')
        expect(root.get(Locator.testId('Dismiss')).props?.style).toMatchObject({
          backgroundColor: 'rgba(0,0,0,0.5)',
        })
        const menu = root.get(Locator.testId('Section menu'))
        const style = menu.props?.style as Record<string, unknown>
        expect(style).toMatchObject({ width: 203, height: 343, position: 'absolute', borderRadius: 16 })
        expect(style.top).toBe(145)
        expect(style.left).toBe(16)
        const rows = menu.children!
        expect(rows.map((r) => r.props?.testID)).toEqual([
          'Edit Section',
          'Add Task',
          'Add Section Above',
          'Add Section Below',
          'Move to',
          'Manage Section',
          'Delete',
        ])
        for (const r of rows)
          expect((r.props?.style as { height: number }).height).toBe(sectionMenu.row)
        const [glyph, label] = rows.at(-1)!.children!
        expect(glyph.props?.color).toBe('#f45b61')
        expect((label.props?.style as { color: string }).color).toBe('#f45b61')
        expect(rows[0].children![0].props?.name).toBe('Pencil')
        yield* fire(root, 'Dismiss')
        expect(model(root).panel).toBe('')
      }),
    ))

  it('keeps the menu on screen for a section low in a long list', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          Locator.fire(root.get(Locator.testId('Toggle Garden')), 'longPress', {
            pageX: 16,
            pageY: 120,
          })
          yield* TestHost.settle
          const style = root.get(Locator.testId('Section menu')).props?.style as { top: number }
          expect(style.top).toBe(161)
          expect(style.top + sectionMenu.height).toBeLessThanOrEqual(model(root).height)
        }),
      notebook((d) => {
        d.tasks.push(...Array.from({ length: 30 }, (_, i) => filed(100 + i, 'Chore ' + i, 'Errands')))
      }),
    ))

  it('still collapses and expands on a tap', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Toggle Garden')
        expect(model(root).collapsed).toContain(JSON.stringify(['work', 'Garden']))
        expect(model(root).panel).toBe('')
        yield* fire(root, 'Toggle Garden')
        expect(model(root).collapsed).not.toContain(JSON.stringify(['work', 'Garden']))
      }),
    ))

  it('gives virtual groups no hold', () =>
    test((root) =>
      Effect.gen(function* () {
        expect(yield* holdable(root, 'Tasks')).toBe(false)
        expect(yield* holdable(root, 'Completed')).toBe(false)
        expect(yield* holdable(root, 'Garden')).toBe(true)
      }),
    ))

  it('gives no hold when tasks are grouped by priority or on a smart list', () =>
    Promise.all([
      test(
        (root) =>
          Effect.gen(function* () {
            expect(yield* holdable(root, 'No Priority')).toBe(false)
          }),
        notebook((d) => {
          d.prefs = withListView(d.prefs, 'work', { group: 'priority' })
        }),
      ),
      test(
        (root) =>
          Effect.sync(() => expect(root.query(Locator.testId('Toggle Garden'))).toBeUndefined()),
        notebook((d) => {
          d.tasks = d.tasks.map((t) => ({ ...t, date: day(now) }))
        }),
        { list: 'today' },
      ),
    ]))

  it('opens beside its column on a Kanban board', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          Locator.fire(root.get(Locator.testId('Toggle Errands')), 'longPress', {
            pageX: 100,
            pageY: 120,
          })
          yield* TestHost.settle
          const style = root.get(Locator.testId('Section menu')).props?.style as { left: number }
          expect(style.left).toBeGreaterThan(16)
          expect(style.left + sectionMenu.width).toBeLessThanOrEqual(model(root).width)
        }),
      notebook((d) => {
        d.prefs = withListView(d.prefs, 'work', { view: 'kanban' })
      }),
    ))
})

describe('section menu actions', () => {
  it('renames the section on every filed task, trashed ones included, and keeps it collapsed', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          yield* fire(root, 'Toggle Garden', 'longPress')
          yield* fire(root, 'Edit Section')
          expect(model(root).fields.name).toBe('Garden')
          yield* type(root, 'Section name', 'Errands')
          yield* fire(root, 'Save section')
          expect(work(root).sections).toEqual(['Errands', 'Garden'])
          yield* type(root, 'Section name', 'Yard')
          yield* fire(root, 'Save section')
          expect(model(root).panel).toBe('')
          expect(work(root).sections).toEqual(['Errands', 'Yard'])
          for (const t of [lilies, bulbs, raked, trashed]) expect(task(root, t.id).section).toBe('Yard')
          expect(task(root, seeds.id).section).toBe('Errands')
          expect(model(root).collapsed).toContain(JSON.stringify(['work', 'Yard']))
        }),
      notebook(),
      { collapsed: [JSON.stringify(['work', 'Garden'])] },
    ))

  it('adds sections directly above and below the held one', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Add Section Above')
        yield* type(root, 'Section name', 'Shed')
        yield* fire(root, 'Save section')
        expect(work(root).sections).toEqual(['Errands', 'Shed', 'Garden'])
        yield* fire(root, 'Toggle Errands', 'longPress')
        yield* fire(root, 'Add Section Below')
        yield* type(root, 'Section name', 'Calls')
        yield* fire(root, 'Save section')
        expect(work(root).sections).toEqual(['Errands', 'Calls', 'Shed', 'Garden'])
        expect(model(root).data.tasks).toHaveLength(7)
      }),
    ))

  it('opens a new task in the held section', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Add Task')
        expect(model(root).panel).toBe('')
        expect(model(root).editor).toMatchObject({ list: 'work', section: 'Garden', title: '' })
      }),
    ))

  it('opens the existing section editor from Manage Section', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Manage Section')
        expect(model(root).panel).toBe('section')
      }),
    ))

  it('moves the section with its tasks and their subtasks to another list', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Move to')
        expect(root.query(Locator.testId('💼 Work'))).toBeUndefined()
        yield* fire(root, 'Dismiss')
        expect(work(root).sections).toEqual(['Errands', 'Garden'])
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Move to')
        yield* fire(root, '🏠 Personal')
        expect(work(root).sections).toEqual(['Errands'])
        const personal = model(root).data.lists.find((l) => l.id === 'personal')!
        expect(personal.sections).toEqual(['Garden'])
        for (const t of [lilies, bulbs, seeds, raked])
          expect(task(root, t.id)).toMatchObject({ list: 'personal', section: 'Garden' })
        expect(task(root, seeds.id).parent).toBe(bulbs.id)
        expect(task(root, trashed.id)).toMatchObject({ list: 'work', section: '', parent: undefined })
        expect(task(root, trashed.id).deleted).toBe(trashed.deleted)
        expect(task(root, bread.id)).toMatchObject({ list: 'work', section: 'Errands' })
      }),
    ))

  it('leaves archived lists out of Move to', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          yield* fire(root, 'Toggle Garden', 'longPress')
          yield* fire(root, 'Move to')
          expect(root.query(Locator.testId('🏠 Personal'))).toBeUndefined()
          expect(root.query(Locator.testId('Inbox'))).toBeDefined()
        }),
      notebook((d) => {
        d.lists = d.lists.map((l) => (l.id === 'personal' ? { ...l, archived: true } : l))
      }),
    ))

  it('confirms a delete, and Cancel changes nothing', () =>
    test((root) =>
      Effect.gen(function* () {
        const before = model(root).data
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Delete')
        expect(model(root).panel).toBe('sectionDelete')
        yield* fire(root, 'Cancel')
        expect(model(root).panel).toBe('')
        expect(model(root).data.tasks).toEqual(before.tasks)
        expect(model(root).data.lists).toEqual(before.lists)
      }),
    ))

  it('deletes the section and keeps its tasks and subtasks in the list', () =>
    test((root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Toggle Garden', 'longPress')
        yield* fire(root, 'Delete')
        yield* fire(root, 'Delete section')
        expect(work(root).sections).toEqual(['Errands'])
        expect(model(root).data.tasks).toHaveLength(7)
        for (const t of [lilies, bulbs, seeds, raked]) expect(task(root, t.id).deleted).toBeUndefined()
        // A task already in Trash keeps its own deletion time.
        expect(task(root, trashed.id).deleted).toBe(trashed.deleted)
        for (const t of [lilies, bulbs, raked, trashed]) expect(task(root, t.id).section).toBe('')
        expect(task(root, bread.id).deleted).toBeUndefined()
        expect(task(root, loose.id).deleted).toBeUndefined()
      }),
    ))

  it('closes harmlessly when the held section no longer exists', () =>
    test(
      (root) =>
        Effect.gen(function* () {
          expect(root.query(Locator.testId('Section menu'))).toBeUndefined()
          yield* fire(root, 'Dismiss')
          expect(model(root).panel).toBe('')
          expect(model(root).data.lists.find((l) => l.id === 'work')!.sections).toEqual([
            'Errands',
            'Garden',
          ])
        }),
      notebook(),
      { panel: 'sectionMenu', fields: { section: 'Gone' } },
    ))
})
