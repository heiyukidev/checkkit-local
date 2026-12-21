import { Effect, Schema, Scope } from 'effect'
import { Component, Renderer, UiSchema, View } from 'effect/ui'
import { describe, expect, it } from 'vitest'
import { applyPatch } from './app'
import { DISMISS, editor } from './editor'
import {
  type HostElement,
  type HostNode,
  type HostTree,
  axisOf,
  makeHostTree,
  nativeProps,
  verticalSwipeOf,
} from './hostTree'
import { fresh, initial } from './initial'
import { blankTask, type Model, type Msg } from './model'
import { ui, type Node } from './ui'

const run = <A>(
  body: (tree: HostTree) => Effect.Effect<A, never, Renderer.Renderer | Scope.Scope>,
): Promise<A> => {
  const tree = makeHostTree()
  return Effect.runPromise(body(tree).pipe(Effect.scoped, Effect.provide(Renderer.layer(tree.host))))
}

const all = (node: HostNode): Array<HostNode> =>
  node._tag === 'Text' ? [node] : [node, ...node.view.children.flatMap(all)]

const byLabel = (tree: HostTree, label: string): HostElement =>
  all(tree.container).find(
    (node): node is HostElement =>
      node._tag === 'Element' && node.view.props.accessibilityLabel === label,
  )!

const propsOf = (tree: HostTree, node: HostElement): Record<string, any> =>
  nativeProps(tree, node, node.view) as Record<string, any>

const Message = UiSchema.TaggedEnum({
  Opened: {},
  Completed: {},
  Dismissed: {},
  Raised: {},
  Tapped: {},
})

// A sheet that closes on a pull down and grows on a pull up, holding a row with a horizontal action.
const Sheet = Component.define({
  name: 'Sheet',
  model: Schema.Array(Schema.String),
  message: Message,
}).make({
  init: () => [],
  update: ($, message) => [...$.model, message._tag],
  view: (h) =>
    h
      .el('view')
      .attr('accessibilityLabel', 'Sheet')
      .on('swipeDown', Message.Dismissed())
      .on('swipeUp', Message.Raised())
      .children(
        h
          .el('press')
          .attr('accessibilityLabel', 'Row')
          .on('press', Message.Opened())
          .on('swipeLeft', Message.Completed())
          .children(h.el('text').children('Buy milk')),
        h.el('press').attr('accessibilityLabel', 'Plain').on('press', Message.Tapped()),
      ),
})

// Only a horizontal handler: a vertical drag here is a scroll and keeps its press.
const Flat = Component.define({
  name: 'Flat',
  model: Schema.Array(Schema.String),
  message: Message,
}).make({
  init: () => [],
  update: ($, message) => [...$.model, message._tag],
  view: (h) =>
    h
      .el('press')
      .attr('accessibilityLabel', 'Row')
      .on('press', Message.Opened())
      .on('swipeLeft', Message.Completed()),
})

const mount = <Name extends string, Model, Msg, Events>(
  tree: HostTree,
  component: Component.Members<Name, {}, Model, Msg, Events, never, never, any>,
) => Renderer.mount<Name, {}, Model, Msg, Events, never, never>(component, {}, tree.container)

/**
 * One finger through `path`, reported by every element in `chain` (innermost first) as RN
 * bubbles it. `cancel` ends it as a native scroll or system takeover would. Returns whether
 * the press under the finger went through.
 */
const drag = (
  tree: HostTree,
  chain: ReadonlyArray<HostElement>,
  path: ReadonlyArray<readonly [number, number]>,
  end: 'release' | 'cancel' = 'release',
) => {
  const handlers = chain.map((node) => propsOf(tree, node))
  const start = { pageX: path[0]![0], pageY: path[0]![1] }
  for (const props of handlers) props.onTouchStart?.({ nativeEvent: start })
  handlers[0]!.onPressIn?.()
  for (const [x, y] of path.slice(1))
    for (const props of handlers) props.onTouchMove?.({ nativeEvent: { pageX: x, pageY: y } })
  if (end === 'cancel') {
    for (const props of handlers) props.onTouchCancel?.()
    return false
  }
  for (const props of handlers) props.onTouchEnd?.()
  return handlers[0]!.onPress?.() as boolean
}

// The reference pull: x523 y984 to y1311 on a 450 dpi screen, so about 116 points down.
const dp = (px: number) => px / (450 / 160)
const pull = [
  [dp(523), dp(984)],
  [dp(523), dp(1040)],
  [dp(524), dp(1150)],
  [dp(523), dp(1311)],
] as const

describe('vertical swipes', () => {
  it('locks to the first clear axis and decides a vertical swipe past the distance', () => {
    expect(axisOf(3, 4)).toBe('pending')
    expect(axisOf(4, 12)).toBe('vertical')
    expect(axisOf(12, 4)).toBe('horizontal')
    expect(axisOf(10, 12)).toBe('pending')
    expect(verticalSwipeOf(0, 116)).toBe('swipeDown')
    expect(verticalSwipeOf(20, -75)).toBe('swipeUp')
    expect(verticalSwipeOf(0, 59)).toBeUndefined()
    expect(verticalSwipeOf(50, 80)).toBeUndefined()
  })

  it('dismisses on the reference pull down and drops the press it ends on', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        const chain = [byLabel(tree, 'Plain'), byLabel(tree, 'Sheet')]
        expect(dp(1311) - dp(984)).toBeCloseTo(116.3, 1)
        expect(drag(tree, chain, pull)).toBe(false)
        expect(root.model()).toEqual(['Dismissed'])
      }),
    ))

  it('raises on a pull up', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        drag(
          tree,
          [byLabel(tree, 'Sheet')],
          [
            [200, 500],
            [200, 480],
            [202, 400],
          ],
        )
        expect(root.model()).toEqual(['Raised'])
      }),
    ))

  it('walks a vertical swipe from a row that has only a horizontal handler up to the sheet', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        drag(
          tree,
          [byLabel(tree, 'Row'), byLabel(tree, 'Sheet')],
          [
            [200, 300],
            [201, 320],
            [200, 420],
          ],
        )
        expect(root.model()).toEqual(['Dismissed'])
      }),
    ))

  it('cancels when the finger comes back toward where it started', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        const chain = [byLabel(tree, 'Sheet')]
        drag(tree, chain, [
          [200, 300],
          [200, 320],
          [200, 420],
          [200, 380],
        ])
        drag(tree, chain, [
          [200, 300],
          [200, 280],
          [200, 200],
          [200, 240],
        ])
        expect(root.model()).toEqual([])
      }),
    ))

  it('keeps a swipe whose finger only wobbles inside the slop at its end', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        drag(
          tree,
          [byLabel(tree, 'Sheet')],
          [
            [200, 300],
            [200, 320],
            [200, 420],
            [200, 414],
          ],
        )
        expect(root.model()).toEqual(['Dismissed'])
      }),
    ))

  it('fires nothing when a scroll or the system cancels the touch', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        drag(tree, [byLabel(tree, 'Sheet')], pull, 'cancel')
        expect(root.model()).toEqual([])
      }),
    ))

  it('never turns a horizontal drag into a vertical swipe, or a vertical one into a row action', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        const chain = [byLabel(tree, 'Row'), byLabel(tree, 'Sheet')]
        // Starts left, then drops far down: locked horizontal, too steep to complete, never dismisses.
        drag(tree, chain, [
          [300, 300],
          [280, 302],
          [220, 420],
        ])
        // Starts down, then drifts far left: locked vertical, so it never completes, and too slanted to dismiss.
        drag(tree, chain, [
          [300, 300],
          [302, 320],
          [180, 400],
        ])
        expect(root.model()).toEqual([])
        // Starts down with a modest drift left: dismisses and never completes.
        drag(tree, chain, [
          [300, 300],
          [302, 320],
          [250, 420],
        ])
        expect(root.model()).toEqual(['Dismissed'])
      }),
    ))

  it('still completes a row on a horizontal swipe inside a vertical sheet, dropping its press', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        const chain = [byLabel(tree, 'Row'), byLabel(tree, 'Sheet')]
        expect(
          drag(tree, chain, [
            [300, 100],
            [280, 102],
            [200, 110],
          ]),
        ).toBe(false)
        expect(root.model()).toEqual(['Completed'])
      }),
    ))

  it('keeps a tap, and a short vertical drag under a vertical handler fires nothing', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Sheet)
        const chain = [byLabel(tree, 'Row'), byLabel(tree, 'Sheet')]
        expect(
          drag(tree, chain, [
            [100, 100],
            [103, 104],
          ]),
        ).toBe(true)
        drag(tree, chain, [
          [100, 100],
          [100, 140],
        ])
        expect(root.model()).toEqual(['Opened'])
      }),
    ))

  it('leaves the press after a vertical drag where nothing handles vertical swipes', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Flat)
        expect(
          drag(
            tree,
            [byLabel(tree, 'Row')],
            [
              [100, 100],
              [100, 120],
              [100, 300],
            ],
          ),
        ).toBe(true)
        expect(root.model()).toEqual(['Opened'])
      }),
    ))

  it('leaves a row with only horizontal swipes deciding from where the finger ends', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Flat)
        drag(
          tree,
          [byLabel(tree, 'Row')],
          [
            [100, 100],
            [100, 115],
            [0, 115],
          ],
        )
        expect(root.model()).toEqual(['Completed'])
      }),
    ))

  it('attaches touch handlers to an element with only a vertical swipe', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Sheet)
        expect(propsOf(tree, byLabel(tree, 'Sheet')).onTouchStart).toBeTypeOf('function')
        expect(propsOf(tree, byLabel(tree, 'Plain')).onTouchStart).toBeUndefined()
      }),
    ))
})

const now = new Date(2026, 11, 12, 22, 0).getTime()
const helper = (
  View as unknown as { makeHelper: (props: {}, elements: undefined) => Parameters<typeof ui>[0] }
).makeHelper({}, undefined)
type El = Extract<Node, { _tag: 'Element' }>
const quickEntry = (m: Model) =>
  [...View.nodes(editor(ui(helper, m)))].find(
    (n): n is El => n._tag === 'Element' && n.attrs.id === 'Quick entry',
  )!
const composer = (over: Partial<Model['editor'] & {}> = {}, panel = ''): Model => ({
  ...initial(fresh(now), now),
  editor: { ...blankTask(now, 'inbox', '2026-12-13'), ...over },
  quick: true,
  panel,
})

describe('quick entry pull down', () => {
  it('dismisses a blank draft, even one dated by a calendar day hold', () => {
    const m = composer()
    const pulled = quickEntry(m).handlers.swipeDown as Msg
    expect(pulled.patch).toEqual(DISMISS)
    const after = applyPatch(m, pulled.patch)
    expect(after.editor).toBeNull()
    expect(after.panel).toBe('')
    expect(quickEntry(composer({ title: '   ', notes: '\n' })).handlers.swipeDown).toBeDefined()
  })

  it('keeps a draft with a title or description', () => {
    expect(quickEntry(composer({ title: 'Buy milk' })).handlers.swipeDown).toBeUndefined()
    expect(quickEntry(composer({ notes: 'Two litres' })).handlers.swipeDown).toBeUndefined()
  })

  it('leaves the priority popover to its own back', () => {
    expect(quickEntry(composer({}, 'editor/priority')).handlers.swipeDown).toBeUndefined()
  })

  it('keeps the title input inside the same wrapper as the draft fills, so it keeps focus', () => {
    const ids = (m: Model) =>
      [...View.nodes(quickEntry(m))]
        .filter((n): n is El => n._tag === 'Element')
        .map((n) => n.attrs.id)
        .filter(Boolean)
    expect(ids(composer())).toContain('What would you like to do?')
    expect(quickEntry(composer()).elementKey).toBe('quick-pull')
    expect(quickEntry(composer({ title: 'B' })).elementKey).toBe('quick-pull')
  })
})
