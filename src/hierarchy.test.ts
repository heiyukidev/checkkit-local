import { describe, it, expect } from 'vitest'
import { Effect } from 'effect'
import { TestHost, Locator } from 'effect/ui/testing'
import { Checkkit } from './app'
import { fresh, initial } from './initial'
import { blankTask, change, day, type Task } from './model'
import { family, level, nest, parents } from './hierarchy'
import { arrange } from './organize'

const now = new Date(2026, 11, 13, 8, 0).getTime()
const today = day(now)
const task = (id: string, extra: Partial<Task> = {}): Task => ({
  ...blankTask(now, 'work'),
  id,
  title: id,
  ...extra,
})
const open = () => TestHost.mount(Checkkit, { initial: initial(fresh(now), now) })
type Root = Effect.Success<ReturnType<typeof open>>

function run(tasks: Task[], list: string, steps: (root: Root) => typeof TestHost.settle) {
  return Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* open()
      for (let n = 0; n < 3; n++) yield* fire(root, 'Continue')
      root.send(change({ save: { tasks }, list }))
      yield* TestHost.settle
      yield* steps(root)
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  )
}
function fire(root: Root, id: string, event = 'press', payload?: unknown) {
  Locator.fire(root.get(Locator.testId(id)), event, payload)
  return TestHost.settle
}
const count = (root: Root, id: string) => root.all(Locator.testId(id)).length
function row(root: Root, title: string) {
  const view = root.get(Locator.testId('Open ' + title)).parent!
  return { indent: (view.props.style as { paddingLeft: number }).paddingLeft }
}
const props = (root: Root, id: string) => {
  const node = root.get(Locator.testId(id))
  return node._tag === 'Element' ? node.props : {}
}
const toggle = props

describe('task hierarchy on screen', () => {
  const orbit = task('orbit', { title: 'QAOrbit', date: today })
  const moon = task('moon', { title: 'QAMoon', parent: 'orbit' })

  it('shows a regular list subtask once, indented under a collapsible parent that keeps child actions', () =>
    run([moon, orbit], 'work', (root) =>
      Effect.gen(function* () {
        expect(count(root, 'Open QAOrbit')).toBe(1)
        expect(count(root, 'Open QAMoon')).toBe(1)
        expect(row(root, 'QAMoon').indent).toBeGreaterThan(row(root, 'QAOrbit').indent)
        expect(props(root, 'Open QAMoon').accessibilityHint).toBe('Subtask of QAOrbit')
        expect(toggle(root, 'Collapse QAOrbit')).toMatchObject({
          accessibilityRole: 'button',
          accessibilityLabel: 'Collapse QAOrbit',
          accessibilityState: { expanded: true },
          accessibilityHint: '1 subtask',
        })
        expect(count(root, 'Collapse QAMoon') + count(root, 'Expand QAMoon')).toBe(0)

        yield* fire(root, 'Collapse QAOrbit')
        expect(count(root, 'Open QAMoon')).toBe(0)
        expect(toggle(root, 'Expand QAOrbit').accessibilityState).toEqual({ expanded: false })
        yield* fire(root, 'Expand QAOrbit')
        expect(count(root, 'Open QAMoon')).toBe(1)

        yield* fire(root, 'Open QAMoon')
        expect(root.model()?.editor?.id).toBe('moon')
        root.send(change({ editor: null }))
        yield* TestHost.settle
        yield* fire(root, 'Complete QAMoon')
        const saved = root.model()!.data.tasks
        expect(saved.find((t) => t.id === 'moon')?.completed).toBe(now)
        expect(saved.find((t) => t.id === 'orbit')?.completed).toBeNull()
        expect(count(root, 'Reopen QAMoon')).toBe(1)
      }),
    ))

  it('counts unfinished descendants in the drawer even when their parent is collapsed', () =>
    run([orbit, moon, task('done', { parent: 'orbit', completed: now })], 'work', (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Collapse QAOrbit')
        yield* fire(root, 'Lists')
        expect(root.text()).toContain('Work2')
        yield* fire(root, 'List Work')
        yield* fire(root, 'Expand QAOrbit')
        yield* fire(root, 'Complete QAMoon')
        yield* fire(root, 'Lists')
        expect(root.text()).toContain('Work1')
      }),
    ))

  it('lists a subtask once in All, nested under its parent instead of beside it', () =>
    run([orbit, moon], 'all', (root) =>
      Effect.gen(function* () {
        expect(count(root, 'Open QAOrbit')).toBe(1)
        expect(count(root, 'Open QAMoon')).toBe(1)
        expect(row(root, 'QAMoon').indent).toBeGreaterThan(row(root, 'QAOrbit').indent)
        yield* fire(root, 'Collapse QAOrbit')
        expect(count(root, 'Open QAMoon')).toBe(0)
      }),
    ))

  it('keeps a subtask that matches a smart list on its own when its parent does not', () =>
    run(
      [
        task('plan', { title: 'Plan trip' }),
        task('book', { title: 'Book train', parent: 'plan', date: today }),
        task('pack', { title: 'Pack', date: today }),
        task('socks', { title: 'Socks', parent: 'pack', date: today }),
      ],
      'today',
      (root) =>
        Effect.gen(function* () {
          expect(count(root, 'Open Plan trip')).toBe(0)
          expect(count(root, 'Open Book train')).toBe(1)
          expect(row(root, 'Book train').indent).toBe(row(root, 'Pack').indent)
          expect(count(root, 'Open Socks')).toBe(1)
          expect(row(root, 'Socks').indent).toBeGreaterThan(row(root, 'Pack').indent)
        }),
    ))

  it('nests deeper levels and collapses each branch on its own', () =>
    run(
      [
        task('a', { title: 'Level one' }),
        task('b', { title: 'Level two', parent: 'a' }),
        task('c', { title: 'Level three', parent: 'b' }),
        task('d', { title: 'Second child', parent: 'a' }),
      ],
      'work',
      (root) =>
        Effect.gen(function* () {
          const [one, two, three] = ['Level one', 'Level two', 'Level three'].map(
            (t) => row(root, t).indent,
          )
          expect(two).toBeGreaterThan(one)
          expect(three).toBeGreaterThan(two)
          expect(row(root, 'Second child').indent).toBe(two)
          expect(toggle(root, 'Collapse Level one').accessibilityHint).toBe('2 subtasks')
          yield* fire(root, 'Collapse Level two')
          expect(count(root, 'Open Level three')).toBe(0)
          expect(count(root, 'Open Second child')).toBe(1)
          yield* fire(root, 'Collapse Level one')
          for (const t of ['Level two', 'Level three', 'Second child'])
            expect(count(root, 'Open ' + t)).toBe(0)
          yield* fire(root, 'Expand Level one')
          expect(count(root, 'Open Level three')).toBe(0)
          expect(count(root, 'Expand Level two')).toBe(1)
        }),
    ))

  it('drags a subtask among its siblings without moving the parent', () =>
    run(
      [
        task('p', { title: 'Parent' }),
        task('x', { title: 'First', parent: 'p' }),
        task('y', { title: 'Second', parent: 'p' }),
      ],
      'work',
      (root) =>
        Effect.gen(function* () {
          yield* fire(root, 'Open Second', 'drag', { dx: 0, dy: -44 })
          expect(root.model()!.data.tasks.map((t) => t.id)).toEqual(['p', 'y', 'x'])
        }),
    ))

  it('drags a parent past a sibling by its rows, counting the subtasks shown under it', () =>
    run(
      [
        task('a', { title: 'Alpha' }),
        task('a1', { title: 'Alpha one', parent: 'a' }),
        task('a2', { title: 'Alpha two', parent: 'a' }),
        task('b', { title: 'Bravo' }),
        task('b1', { title: 'Bravo one', parent: 'b' }),
        task('b2', { title: 'Bravo two', parent: 'b' }),
        task('c', { title: 'Charlie' }),
      ],
      'work',
      (root) =>
        Effect.gen(function* () {
          // One row down lands inside Bravo's three rows, so Alpha stays put.
          yield* fire(root, 'Open Alpha', 'drag', { dx: 0, dy: 44 })
          expect(root.model()!.data.tasks.map((t) => t.id)[0]).toBe('a')
          // Three rows down clears Bravo and its subtasks, but not Charlie.
          yield* fire(root, 'Open Alpha', 'drag', { dx: 0, dy: 132 })
          const order = root
            .model()!
            .data.tasks.filter((t) => !t.parent)
            .map((t) => t.id)
          expect(order).toEqual(['b', 'a', 'c'])
        }),
    ))

  it('shows every task once when parents are missing, deleted or point in a cycle', () => {
    const broken = [
      task('lost', { title: 'Orphan', parent: 'gone' }),
      task('self', { title: 'Self', parent: 'self' }),
      task('ping', { title: 'Ping', parent: 'pong' }),
      task('pong', { title: 'Pong', parent: 'ping' }),
      task('under', { title: 'Under cycle', parent: 'ping' }),
      task('binned', { title: 'Binned', deleted: now }),
      task('kept', { title: 'Kept', parent: 'binned' }),
    ]
    const titles = ['Orphan', 'Self', 'Ping', 'Pong', 'Under cycle', 'Kept']
    return Promise.all(
      ['work', 'all'].map((list) =>
        run(broken, list, (root) =>
          Effect.sync(() => {
            for (const t of titles) expect(count(root, 'Open ' + t), `${list} ${t}`).toBe(1)
            expect(count(root, 'Open Binned')).toBe(0)
            expect(row(root, 'Under cycle').indent).toBeGreaterThan(row(root, 'Ping').indent)
            expect(row(root, 'Pong').indent).toBe(row(root, 'Orphan').indent)
          }),
        ),
      ),
    )
  })

  it('moves a task to another list with every level of subtasks', () =>
    run(
      [
        task('a', { title: 'Root' }),
        task('b', { title: 'Child', parent: 'a' }),
        task('c', { title: 'Grandchild', parent: 'b' }),
      ],
      'work',
      (root) =>
        Effect.gen(function* () {
          yield* fire(root, 'Open Root')
          yield* fire(root, 'List')
          yield* fire(root, 'List personal')
          expect(root.model()!.data.tasks.map((t) => t.list)).toEqual([
            'personal',
            'personal',
            'personal',
          ])
        }),
    ))

  it('never shows a task on a parent cycle as its own parent or subtask in the editor', () =>
    run(
      [
        task('self', { title: 'Self', parent: 'self' }),
        task('ping', { title: 'Ping', parent: 'pong' }),
        task('pong', { title: 'Pong', parent: 'ping' }),
      ],
      'work',
      (root) =>
        Effect.gen(function* () {
          for (const [title, id] of [
            ['Self', 'self'],
            ['Ping', 'ping'],
          ]) {
            yield* fire(root, 'Open ' + title)
            expect(count(root, 'Parent task'), title).toBe(0)
            expect(root.all(Locator.attr('id', /^Open subtask /)).length, title).toBe(0)
            expect(root.model()?.editor?.id).toBe(id)
            root.send(change({ editor: null, panel: '', fields: {} }))
            yield* TestHost.settle
          }
        }),
    ))

  it('offers Add subtask down to the fifth level and no further', () => {
    const chain = [1, 2, 3, 4, 5].map((n) =>
      task('l' + n, { title: 'L' + n, parent: n > 1 ? 'l' + (n - 1) : undefined }),
    )
    return run(chain, 'work', (root) =>
      Effect.gen(function* () {
        yield* fire(root, 'Open L4')
        yield* fire(root, 'More')
        expect(count(root, 'Add subtask')).toBe(1)
        root.send(change({ editor: chain[4], panel: '', fields: {} }))
        yield* TestHost.settle
        yield* fire(root, 'More')
        expect(count(root, 'Add subtask')).toBe(0)
      }),
    )
  })
})

describe('task families', () => {
  const tree = [
    task('a'),
    task('b', { parent: 'a' }),
    task('c', { parent: 'b' }),
    task('old', { parent: 'b', deleted: 1 }),
    task('d', { parent: 'old', deleted: 1 }),
    task('other'),
  ]

  it('trashes, restores and purges every level together and keeps older deletions', () => {
    const trashed = arrange(tree, ['a'], 'trash', 5)
    expect(trashed.map((t) => t.deleted)).toEqual([5, 5, 5, 1, 1, undefined])
    const restored = arrange(trashed, ['a'], 'restore', 6)
    expect(restored.map((t) => t.deleted)).toEqual([undefined, undefined, undefined, 1, 1, undefined])
    expect(arrange(trashed, ['a'], 'purge', 7).map((t) => t.id)).toEqual(['other'])
  })

  it('keeps separate deletions apart when the screen clock has not ticked', () => {
    const childFirst = arrange(tree, ['b'], 'trash', 5)
    const both = arrange(childFirst, ['a'], 'trash', 5)
    const restored = arrange(both, ['a'], 'restore', 6)
    expect(restored).toEqual(childFirst)
    expect(arrange(restored, ['b'], 'restore', 7)).toEqual(tree)
  })

  it('keeps active descendants when permanently deleting a parent from an older notebook', () => {
    const mixed = [
      task('a', { deleted: 1 }),
      task('b', { parent: 'a', deleted: 1 }),
      task('c', { parent: 'b' }),
      task('d', { parent: 'c' }),
    ]
    expect(arrange(mixed, ['a'], 'purge', 7)).toEqual([task('c'), task('d', { parent: 'c' })])
  })

  it('restores a subtask alone to the top level while its parent stays in the Trash', () => {
    const trashed = arrange(tree, ['a'], 'trash', 5)
    const restored = arrange(trashed, ['c'], 'restore', 6)
    expect(restored.find((t) => t.id === 'c')).toMatchObject({ deleted: undefined, parent: undefined })
    expect(restored.find((t) => t.id === 'b')?.deleted).toBe(5)
  })

  it('stops at cycles and missing parents', () => {
    const loop = [
      task('x', { parent: 'y' }),
      task('y', { parent: 'x' }),
      task('z', { parent: 'x' }),
      task('m', { parent: 'missing' }),
    ]
    expect([...parents(loop)]).toEqual([['z', 'x']])
    expect([...family(loop, ['x'])].sort()).toEqual(['x', 'z'])
    expect(level(loop, 'z')).toBe(2)
    expect(level(loop, 'm')).toBe(1)
    expect(arrange(loop, ['x'], 'trash', 3).map((t) => !!t.deleted)).toEqual([true, false, true, false])
  })

  it('nests a task under its nearest ancestor on screen when the ones between are elsewhere', () => {
    const [a, b, c] = [task('a'), task('b', { parent: 'a' }), task('c', { parent: 'b' })]
    const rows = nest([c, a], parents([a, b, c]), () => false)
    expect(rows.map((r) => [r.task.id, r.depth, r.parent?.id])).toEqual([
      ['a', 0, undefined],
      ['c', 1, 'a'],
    ])
    expect(nest([a, c], parents([a, b, c]), (id) => id === 'a').map((r) => r.task.id)).toEqual(['a'])
  })
})

it('restores a separately trashed branch to its original list after its active ancestors move', () =>
  run(
    [
      task('root'),
      task('child', { parent: 'root' }),
      task('branch', { parent: 'child', deleted: now }),
      task('leaf', { parent: 'branch', deleted: now }),
    ],
    'work',
    (root) =>
      Effect.gen(function* () {
        for (const id of ['Open root', 'List', 'List personal']) yield* fire(root, id)
        root.send(change({ editor: null, list: 'trash' }))
        yield* TestHost.settle
        yield* fire(root, 'Open branch')
        yield* fire(root, 'Restore')
        root.send(change({ list: 'work' }))
        yield* TestHost.settle
        expect(count(root, 'Open branch')).toBe(1)
        expect(count(root, 'Collapse branch')).toBe(1)
        expect(count(root, 'Open leaf')).toBe(1)
        expect(root.model()!.data.tasks.find((t) => t.id === 'branch')?.parent).toBeUndefined()
        expect(root.model()!.data.tasks.find((t) => t.id === 'child')?.list).toBe('personal')
      }),
  ))
