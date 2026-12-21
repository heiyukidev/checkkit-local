import { Effect, Exit, Schema, Scope } from 'effect'
import { Component, Mount, Renderer, UiSchema } from 'effect/ui'
import { describe, expect, it } from 'vitest'
import {
  type ElementView,
  type HostElement,
  type HostNode,
  type HostTree,
  makeHostTree,
  nativeProps,
  swipeOf,
} from './hostTree'

const run = <A>(
  body: (tree: HostTree) => Effect.Effect<A, never, Renderer.Renderer | Scope.Scope>,
): Promise<A> => {
  const tree = makeHostTree()
  return Effect.runPromise(body(tree).pipe(Effect.scoped, Effect.provide(Renderer.layer(tree.host))))
}

const nextCommit = (tree: HostTree) =>
  Effect.callback<void>((resume) => {
    const off = tree.onCommit(() => {
      off()
      resume(Effect.void)
    })
    return Effect.sync(off)
  })

const microtask = Effect.promise(() => Promise.resolve())

/** The committed tree as React would read it, one line. */
const show = (node: HostNode): string => {
  if (node._tag === 'Text') return JSON.stringify(node.view)
  const props = Object.entries(node.view.props)
    .filter(([, value]) => typeof value !== 'function')
    .map(([name, value]) => ` ${name}=${JSON.stringify(value)}`)
    .join('')
  return `<${node.tag}${props}>${node.view.children.map(show).join('')}</${node.tag}>`
}

const all = (node: HostNode): Array<HostNode> =>
  node._tag === 'Text' ? [node] : [node, ...node.view.children.flatMap(all)]

const byLabel = (tree: HostTree, label: string): HostElement => {
  const found = all(tree.container).find(
    (node): node is HostElement =>
      node._tag === 'Element' && node.view.props.accessibilityLabel === label,
  )
  if (found === undefined) throw new Error(`Nothing labelled ${label} in ${show(tree.container)}`)
  return found
}

const propsOf = (tree: HostTree, node: HostElement): Record<string, any> =>
  nativeProps(tree, node, node.view) as Record<string, any>

/**
 * `Renderer.mount` with a host-neutral component. Without a vocabulary the component's
 * requirements infer as `unknown`, so they are pinned to none, as the app's mount does.
 */
const mount = <Name extends string, Model, Msg, Events>(
  tree: HostTree,
  component: Component.Members<Name, {}, Model, Msg, Events, never, never, any>,
  fallback?: Parameters<typeof Renderer.mount<Name, {}, Model, Msg, Events, never, never>>[3],
) => Renderer.mount<Name, {}, Model, Msg, Events, never, never>(component, {}, tree.container, fallback)

const Task = Schema.Struct({ id: Schema.String, title: Schema.String })

const ListMessage = UiSchema.TaggedEnum({
  Opened: { id: Schema.String },
  Reversed: {},
  Removed: { id: Schema.String },
  Renamed: { id: Schema.String, title: Schema.String },
})

const List = Component.define({
  name: 'List',
  model: Schema.Struct({ tasks: Schema.Array(Task), opened: Schema.Array(Schema.String) }),
  message: ListMessage,
}).make({
  init: () => ({
    tasks: [
      { id: 'a', title: 'Buy milk' },
      { id: 'b', title: 'Call mum' },
      { id: 'c', title: 'File taxes' },
    ],
    opened: [],
  }),
  update: {
    Opened: ($, { id }) => $.evolve({ opened: [...$.model.opened, id] }),
    Reversed: ($) => $.evolve({ tasks: [...$.model.tasks].reverse() }),
    Removed: ($, { id }) => $.evolve({ tasks: $.model.tasks.filter((task) => task.id !== id) }),
    Renamed: ($, { id, title }) =>
      $.evolve({ tasks: $.model.tasks.map((task) => (task.id === id ? { ...task, title } : task)) }),
  },
  view: (h, model) =>
    h
      .el('scroll')
      .prop('className', 'flex-1')
      .children(
        ...model.tasks.map((task) =>
          h
            .el('press')
            .key(task.id)
            .attr('accessibilityLabel', task.title)
            .on('press', ListMessage.Opened({ id: task.id }))
            .children(h.el('text').prop('numberOfLines', 1).children(task.title)),
        ),
      ),
})

describe('host tree on effect/ui', () => {
  it('mounts the tree and publishes it at the first commit', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, List)
        expect(tree.commits()).toBeGreaterThan(0)
        expect(show(tree.container)).toBe(
          '<root><scroll className="flex-1">' +
            '<press accessibilityLabel="Buy milk"><text numberOfLines=1>"Buy milk"</text></press>' +
            '<press accessibilityLabel="Call mum"><text numberOfLines=1>"Call mum"</text></press>' +
            '<press accessibilityLabel="File taxes"><text numberOfLines=1>"File taxes"</text></press>' +
            '</scroll></root>',
        )
        expect(byLabel(tree, 'Buy milk').view.events).toEqual(new Set(['press']))
      }),
    ))

  it('patches text in place, keeping every node', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, List)
        const before = all(tree.container)
        const row = byLabel(tree, 'Call mum')
        const text = all(row).find((node) => node._tag === 'Text')!
        root.send(ListMessage.Renamed({ id: 'b', title: 'Call dad' }))
        yield* nextCommit(tree)
        const after = all(tree.container)
        expect(after).toHaveLength(before.length)
        after.forEach((node, index) => expect(node).toBe(before[index]))
        expect(text.view).toBe('Call dad')
        expect(row.view.props.accessibilityLabel).toBe('Call dad')
      }),
    ))

  it('moves keyed rows without recreating them', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, List)
        const scroll = tree.container.view.children[0] as HostElement
        const [a, b, c] = scroll.view.children
        root.send(ListMessage.Reversed())
        yield* nextCommit(tree)
        expect(scroll.view.children).toEqual([c, b, a])
        expect(scroll.view.children[0]).toBe(c)
        expect(scroll.view.children.map((node) => node.id)).toEqual([c!.id, b!.id, a!.id])
      }),
    ))

  it('detaches a removed row, which then gets no events', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, List)
        const row = byLabel(tree, 'Call mum')
        root.send(ListMessage.Removed({ id: 'b' }))
        yield* nextCommit(tree)
        expect(tree.host.parentOf(row)).toBeUndefined()
        expect(all(tree.container)).not.toContain(row)
        expect(propsOf(tree, row).onPress()).toBe(false)
        expect(root.model()?.opened).toEqual([])
      }),
    ))

  it('sends a press from the RN callback to update', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, List)
        const props = propsOf(tree, byLabel(tree, 'File taxes'))
        expect(props.accessibilityRole).toBe('button')
        expect(props.onLongPress).toBeUndefined()
        expect(props.onPress()).toBe(true)
        expect(root.model()?.opened).toEqual(['c'])
      }),
    ))

  it('notifies a watcher once per flush, however many messages it holds', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, List)
        const row = byLabel(tree, 'Buy milk')
        const text = all(row).find((node) => node._tag === 'Text')!
        let rowCalls = 0
        let textCalls = 0
        let untouched = 0
        tree.watch(row, () => rowCalls++)
        tree.watch(text, () => textCalls++)
        tree.watch(byLabel(tree, 'Call mum'), () => untouched++)
        root.send(ListMessage.Renamed({ id: 'a', title: 'Buy oat milk' }))
        root.send(ListMessage.Renamed({ id: 'a', title: 'Buy soy milk' }))
        yield* nextCommit(tree)
        expect(textCalls).toBe(1)
        expect(rowCalls).toBe(1)
        expect(untouched).toBe(0)
        expect(text.view).toBe('Buy soy milk')
      }),
    ))

  it("empties the container and commits when the mount's scope closes", async () => {
    const tree = makeHostTree()
    let commitsAfterClose = 0
    await Effect.runPromise(
      Effect.gen(function* () {
        const scope = yield* Scope.make()
        yield* mount(tree, List).pipe(Scope.provide(scope))
        expect(tree.container.view.children).toHaveLength(1)
        tree.onCommit(() => commitsAfterClose++)
        yield* Scope.close(scope, Exit.void)
      }).pipe(Effect.provide(Renderer.layer(tree.host))),
    )
    expect(commitsAfterClose).toBeGreaterThan(0)
    expect(tree.container.view.children).toEqual([])
  })
})

const NestedMessage = UiSchema.TaggedEnum({ PressedCard: {}, HeldButton: {}, Ignored: {} })

const Nested = Component.define({
  name: 'Nested',
  model: Schema.Array(Schema.String),
  message: NestedMessage,
}).make({
  init: () => [],
  update: ($, message) => [...$.model, message._tag],
  view: (h) =>
    h
      .el('press')
      .attr('accessibilityLabel', 'Card')
      .on('press', NestedMessage.PressedCard())
      .children(
        h
          .el('press')
          .attr('accessibilityLabel', 'Button')
          .on('longPress', NestedMessage.HeldButton())
          .children(h.el('text').children('Hold')),
        h
          .el('press')
          .attr('accessibilityLabel', 'Maybe')
          .on('press', () => undefined)
          .children(h.el('text').children('Nothing')),
      ),
})

describe('event routing', () => {
  it('gives an event to the innermost element with a handler for it', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Nested)
        const button = propsOf(tree, byLabel(tree, 'Button'))
        expect(button.onPress()).toBe(true)
        expect(button.onLongPress()).toBe(true)
        expect(root.model()).toEqual(['PressedCard', 'HeldButton'])
      }),
    ))

  it('ignores a handler that returns undefined, without asking the card', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Nested)
        expect(propsOf(tree, byLabel(tree, 'Maybe')).onPress()).toBe(false)
        expect(root.model()).toEqual([])
      }),
    ))

  it('returns false for an event nothing handles', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Nested)
        expect(tree.fire(byLabel(tree, 'Card'), 'close')).toBe(false)
      }),
    ))
})

const FormMessage = UiSchema.TaggedEnum({
  ChangedTitle: { title: Schema.String },
  SubmittedTitle: { title: Schema.String },
  ToggledDone: { done: Schema.Boolean },
  Focused: {},
  Blurred: {},
  ClosedSheet: {},
})

const Form = Component.define({
  name: 'Form',
  model: Schema.Struct({
    title: Schema.String,
    done: Schema.Boolean,
    submitted: Schema.Array(Schema.String),
    focus: Schema.Array(Schema.String),
    open: Schema.Boolean,
  }),
  message: FormMessage,
}).make({
  init: () => ({ title: '', done: false, submitted: [], focus: [], open: true }),
  update: {
    // A title stops at 8 characters: a longer edit is answered with the current Model.
    ChangedTitle: ($, { title }) => (title.length > 8 ? $.model : $.evolve({ title })),
    SubmittedTitle: ($, { title }) => $.evolve({ submitted: [...$.model.submitted, title], title: '' }),
    ToggledDone: ($, { done }) => $.evolve({ done }),
    Focused: ($) => $.evolve({ focus: [...$.model.focus, 'focus'] }),
    Blurred: ($) => $.evolve({ focus: [...$.model.focus, 'blur'] }),
    ClosedSheet: ($) => $.evolve({ open: false }),
  },
  view: (h, model) =>
    h.el('keyboard').children(
      model.open &&
        h
          .el('modal')
          .prop('animationType', 'slide')
          .on('close', FormMessage.ClosedSheet())
          .children(
            h
              .el('input')
              .attr('accessibilityLabel', 'Title')
              .prop('className', 'text-base')
              .prop('value', model.title)
              .on('change', (title) =>
                String(title).includes('\n')
                  ? undefined
                  : FormMessage.ChangedTitle({ title: String(title) }),
              )
              .on('submit', (title) => FormMessage.SubmittedTitle({ title: String(title) }))
              .on('focus', FormMessage.Focused())
              .on('blur', FormMessage.Blurred()),
            h
              .el('switch')
              .attr('accessibilityLabel', 'Done')
              .prop('className', 'ignored')
              .prop('value', model.done)
              .on('change', (done) => FormMessage.ToggledDone({ done: done === true })),
            h.el('icon').prop('name', 'Check').prop('size', 18).attr('accessibilityLabel', 'Done mark'),
            h.el('image').attr('accessibilityLabel', 'Cover').prop('source', 'file:///cover.jpg'),
          ),
    ),
})

describe('inputs', () => {
  it('sends typed text and switch flips as raw values, keeping the same nodes', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Form)
        const input = byLabel(tree, 'Title')
        const toggle = byLabel(tree, 'Done')
        // Every view React is shown: a stale one would snap the draft back mid-typing.
        const typed: Array<unknown> = []
        const flipped: Array<unknown> = []
        tree.watch(input, () => typed.push(input.view.props.value))
        tree.watch(toggle, () => flipped.push(toggle.view.props.value))
        for (const text of ['B', 'Bu', 'Buy']) {
          expect(propsOf(tree, input).onChangeText(text)).toBe(true)
          yield* nextCommit(tree)
          yield* microtask
        }
        expect(typed).toEqual(['B', 'Bu', 'Buy'])
        expect(byLabel(tree, 'Title')).toBe(input)
        expect(propsOf(tree, toggle).onValueChange(true)).toBe(true)
        yield* nextCommit(tree)
        yield* microtask
        expect(flipped).toEqual([true])
        expect(byLabel(tree, 'Done')).toBe(toggle)
        expect(root.model()).toMatchObject({ title: 'Buy', done: true })
      }),
    ))

  it('submits the text and reports focus and blur', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Form)
        const props = propsOf(tree, byLabel(tree, 'Title'))
        props.onFocus()
        props.onSubmitEditing({ nativeEvent: { text: 'Buy milk' } })
        props.onBlur()
        yield* nextCommit(tree)
        expect(root.model()).toMatchObject({ submitted: ['Buy milk'], focus: ['focus', 'blur'] })
        expect(byLabel(tree, 'Title').view.props.value).toBe('')
      }),
    ))

  it('republishes the committed value after an edit the Model refused', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Form)
        const input = byLabel(tree, 'Title')
        propsOf(tree, input).onChangeText('Buy milk')
        yield* nextCommit(tree)
        let calls = 0
        tree.watch(input, () => calls++)
        const accepted = input.view
        // Answered with the current Model: no flush, so the host settles it after the event.
        expect(propsOf(tree, input).onChangeText('Buy milk!')).toBe(true)
        yield* microtask
        expect(calls).toBe(1)
        expect(input.view).not.toBe(accepted)
        expect(input.view.props.value).toBe('Buy milk')
        // Ignored by the handler: settled at once.
        expect(propsOf(tree, input).onChangeText('Buy\nmilk')).toBe(false)
        expect(calls).toBe(2)
        expect(input.view.props.value).toBe('Buy milk')
      }),
    ))

  it("closes the modal from onRequestClose, Android's back button", () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Form)
        const keyboard = tree.container.view.children[0] as HostElement
        const modal = keyboard.view.children.find(
          (node): node is HostElement => node._tag === 'Element' && node.tag === 'modal',
        )!
        expect(modal.view.props.animationType).toBe('slide')
        expect(propsOf(tree, modal).onRequestClose()).toBe(true)
        yield* nextCommit(tree)
        expect(root.model()?.open).toBe(false)
        expect(keyboard.view.children.filter((node) => node._tag === 'Element')).toEqual([])
      }),
    ))

  it('strips what RN components must not get, and fills icon and image defaults', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Form)
        expect(propsOf(tree, byLabel(tree, 'Done')).className).toBeUndefined()
        const icon = propsOf(tree, byLabel(tree, 'Done mark'))
        expect(icon.name).toBeUndefined()
        expect(icon).toMatchObject({ size: 18, accessible: true, accessibilityRole: 'image' })
        expect(propsOf(tree, byLabel(tree, 'Cover')).source).toEqual({ uri: 'file:///cover.jpg' })
        expect(propsOf(tree, byLabel(tree, 'Title')).className).toBe('text-base')
      }),
    ))
})

const RowMessage = UiSchema.TaggedEnum({ Opened: {}, Completed: {}, Snoozed: {}, Tapped: {} })

const Row = Component.define({
  name: 'Row',
  model: Schema.Array(Schema.String),
  message: RowMessage,
}).make({
  init: () => [],
  update: ($, message) => [...$.model, message._tag],
  view: (h) =>
    h
      .el('view')
      .attr('accessibilityLabel', 'List')
      .on('swipeRight', RowMessage.Snoozed())
      .children(
        h
          .el('press')
          .attr('accessibilityLabel', 'Row')
          .on('press', RowMessage.Opened())
          .on('swipeLeft', RowMessage.Completed())
          .children(h.el('text').children('Buy milk')),
        h.el('press').attr('accessibilityLabel', 'Other').on('press', RowMessage.Tapped()),
      ),
})

const swipe = (
  tree: HostTree,
  chain: ReadonlyArray<HostElement>,
  from: [number, number],
  to: [number, number],
) => {
  const handlers = chain.map((node) => propsOf(tree, node))
  const start = { pageX: from[0], pageY: from[1] }
  const move = { pageX: to[0], pageY: to[1] }
  // Touch events bubble: the innermost element first, then each ancestor with handlers.
  for (const props of handlers) props.onTouchStart?.({ nativeEvent: start })
  handlers[0]!.onPressIn?.()
  for (const props of handlers) props.onTouchMove?.({ nativeEvent: move })
  for (const props of handlers) props.onTouchEnd?.()
  return handlers[0]!.onPress?.()
}

describe('swipes', () => {
  it('decides a swipe from a horizontal drag past the distance', () => {
    expect(swipeOf(-60, 0)).toBe('swipeLeft')
    expect(swipeOf(75, 20)).toBe('swipeRight')
    expect(swipeOf(59, 0)).toBeUndefined()
    expect(swipeOf(80, 50)).toBeUndefined()
  })

  it('swipes the row left, dropping the press that ends the drag', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Row)
        const chain = [byLabel(tree, 'Row'), byLabel(tree, 'List')]
        expect(swipe(tree, chain, [300, 100], [200, 110])).toBe(false)
        expect(root.model()).toEqual(['Completed'])
      }),
    ))

  it("walks a swipe the row doesn't handle up to the list", () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Row)
        swipe(tree, [byLabel(tree, 'Row'), byLabel(tree, 'List')], [100, 100], [200, 90])
        expect(root.model()).toEqual(['Snoozed'])
      }),
    ))

  it('leaves a tap and a vertical scroll alone', () =>
    run((tree) =>
      Effect.gen(function* () {
        const root = yield* mount(tree, Row)
        const chain = [byLabel(tree, 'Row'), byLabel(tree, 'List')]
        expect(swipe(tree, chain, [100, 100], [104, 102])).toBe(true)
        swipe(tree, chain, [100, 100], [130, 300])
        expect(propsOf(tree, byLabel(tree, 'Other')).onPress()).toBe(true)
        expect(root.model()).toEqual(['Opened', 'Opened', 'Tapped'])
      }),
    ))

  it('attaches touch handlers only to elements with a swipe handler', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Row)
        expect(propsOf(tree, byLabel(tree, 'Other')).onTouchStart).toBeUndefined()
        expect(propsOf(tree, byLabel(tree, 'Row')).onTouchStart).toBeTypeOf('function')
      }),
    ))
})

// A host-neutral element's node is `unknown` to `onMount`.
const Measure = Mount.make('Measure', { args: {} }, (node: unknown) =>
  Effect.sync(() => {
    ;(node as HostElement).instance = 'measured'
    return Component.noop
  }),
)

const Mounted = Component.define({
  name: 'Mounted',
  model: Schema.Null,
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => null,
  update: {},
  view: (h) => h.el('view').attr('accessibilityLabel', 'Box').onMount(Measure({})),
})

const Unknown = Component.define({
  name: 'Unknown',
  model: Schema.Null,
  message: UiSchema.TaggedEnum({}),
}).make({
  init: () => null,
  update: {},
  view: (h) => h.el('div'),
})

describe('host contract', () => {
  it('runs onMount work with the host node', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Mounted)
        yield* microtask
        yield* Effect.yieldNow
        expect(byLabel(tree, 'Box').instance).toBe('measured')
      }),
    ))

  it('refuses a tag outside the vocabulary, failing only that component', () =>
    run((tree) =>
      Effect.gen(function* () {
        yield* mount(tree, Unknown, { fallback: (_, h) => h.el('text').children('Broke') })
        expect(show(tree.container)).toBe('<root><text>"Broke"</text></root>')
      }),
    ))

  it("publishes a node's view only at commit", () => {
    const tree = makeHostTree()
    const view = tree.host.createElement('view', {})
    const before: ElementView = (view as HostElement).view
    tree.host.setProp(view, 'className', 'p-4')
    tree.host.insertBefore(tree.container, view, undefined)
    expect((view as HostElement).view).toBe(before)
    expect(tree.container.view.children).toEqual([])
    tree.host.commit!()
    expect((view as HostElement).view.props).toEqual({ className: 'p-4' })
    expect(tree.container.view.children).toEqual([view])
  })
})

const ClockInput = Component.define({
  name: 'ClockInput',
  model: Schema.Array(Schema.String),
  message: Schema.String,
}).make({
  init: () => [],
  update: ($, message) => [...$.model, message],
  view: (h) =>
    h
      .el('view')
      .attr('accessibilityLabel', 'Dial')
      .on('point', (value) => JSON.stringify(value))
      .children(
        h
          .el('scroll')
          .attr('accessibilityLabel', 'Wheel')
          .on('settled', (value) => String(value)),
      ),
})

it('maps native dial touches and wheel stops, waiting for momentum when needed', () =>
  run((tree) =>
    Effect.gen(function* () {
      const root = yield* mount(tree, ClockInput)
      const dial = propsOf(tree, byLabel(tree, 'Dial'))
      const wheel = propsOf(tree, byLabel(tree, 'Wheel'))
      expect(dial.onStartShouldSetResponder()).toBe(true)
      dial.onResponderMove({ nativeEvent: { locationX: 10, locationY: 15 } })
      dial.onResponderRelease({ nativeEvent: { locationX: 18, locationY: 21 } })
      const contentOffset = { y: 42 }
      wheel.onScrollEndDrag({ nativeEvent: { contentOffset, targetContentOffset: { y: 84 } } })
      wheel.onScrollEndDrag({ nativeEvent: { contentOffset, velocity: { y: 0 } } })
      wheel.onScrollEndDrag({ nativeEvent: { contentOffset } })
      wheel.onScrollEndDrag({ nativeEvent: { contentOffset, velocity: { y: 5 } } })
      wheel.onMomentumScrollEnd({ nativeEvent: { contentOffset: { y: 126 } } })
      yield* microtask
      expect(root.model()).toEqual([
        JSON.stringify({ x: 10, y: 15, released: false }),
        JSON.stringify({ x: 18, y: 21, released: true }),
        '84',
        '42',
        '42',
        '126',
      ])
    }),
  ))
