/**
 * The tree effect/ui's renderer writes for the native host, and what React reads from it.
 *
 * The renderer mutates plain nodes (`HostElement`, `HostText`). React never reads those live
 * fields: at each commit every node the flush touched gets a new immutable `view`, and only
 * then are its watchers told. A React render that lands mid-flush therefore never sees half a
 * patch, and a node nothing touched keeps its `view`, so React skips it.
 *
 * Nothing here imports React or React Native, so the whole host, event routing included, runs
 * under Vitest against the real renderer. `nativeHost.tsx` only maps views onto RN components.
 */
import type { Renderer } from 'effect/ui'

export const tags = [
  'view',
  'safe',
  'text',
  'press',
  'input',
  'scroll',
  'switch',
  'icon',
  'modal',
  'keyboard',
  'image',
] as const

export type Tag = (typeof tags)[number]

const tagSet: ReadonlySet<string> = new Set(tags)

/** What React renders for an element: its props, children and the events it has handlers for. */
export interface ElementView {
  readonly props: Readonly<Record<string, unknown>>
  readonly children: ReadonlyArray<HostNode>
  readonly events: ReadonlySet<string>
}

export interface HostElement {
  readonly _tag: 'Element'
  /** Unique for the tree's life: React's key, so a moved node is moved, never remounted. */
  readonly id: number
  /** `"root"` only for the container. */
  readonly tag: Tag | 'root'
  parent: HostElement | undefined
  readonly props: Record<string, unknown>
  readonly children: Array<HostNode>
  events: Renderer.Events | undefined
  /** The last committed state. Replaced, never mutated. */
  view: ElementView
  /** The mounted RN component instance, for a Command that reaches it with `Renderer.Refs`. */
  instance: unknown
}

export interface HostText {
  readonly _tag: 'Text'
  readonly id: number
  text: string
  parent: HostElement | undefined
  /** The last committed text. */
  view: string
}

export type HostNode = HostElement | HostText

export type SwipeEvent = 'swipeLeft' | 'swipeRight'

/** How far a horizontal drag must travel, in points, to count as a swipe on release. */
export const swipeDistance = 60

/** How far a horizontal drag travels before it stops being a tap. */
export const dragSlop = 10

const horizontal = (dx: number, dy: number, distance: number): boolean =>
  Math.abs(dx) >= distance && Math.abs(dx) > 2 * Math.abs(dy)

/** The swipe a drag ends as, or `undefined` when it is too short or not horizontal enough. */
export const swipeOf = (dx: number, dy: number): SwipeEvent | undefined =>
  horizontal(dx, dy, swipeDistance) ? (dx < 0 ? 'swipeLeft' : 'swipeRight') : undefined

/** Whether a drag so far is a horizontal drag rather than a tap or a vertical scroll. */
export const isDrag = (dx: number, dy: number): boolean => horizontal(dx, dy, dragSlop)

export type VerticalSwipeEvent = 'swipeUp' | 'swipeDown'

const verticalEvents: ReadonlyArray<VerticalSwipeEvent> = ['swipeUp', 'swipeDown']

/** The vertical swipe a drag ends as, by the same distance and 2:1 dominance as a horizontal one. */
export const verticalSwipeOf = (dx: number, dy: number): VerticalSwipeEvent | undefined =>
  horizontal(dy, dx, swipeDistance) ? (dy < 0 ? 'swipeUp' : 'swipeDown') : undefined

/** The axis a drag locks to once it leaves the tap slop. A diagonal drag stays pending. */
export const axisOf = (dx: number, dy: number): 'horizontal' | 'vertical' | 'pending' =>
  isDrag(dx, dy) ? 'horizontal' : horizontal(dy, dx, dragSlop) ? 'vertical' : 'pending'

export interface TouchPoint {
  readonly pageX: number
  readonly pageY: number
}

/**
 * Turns RN touch and press callbacks into swipe and press events.
 *
 * One gesture at a time. Touch events bubble, so each element with a swipe handler on the way
 * up reports the same touch: the first, innermost, one owns the gesture and the others are
 * ignored, recognised by the identical native event object. A press that ends a horizontal
 * drag is dropped, so swiping a pressable row doesn't also open it.
 *
 * Vertical swipes lock to the first clear axis, so a drag that began horizontal never ends as
 * `swipeUp` or `swipeDown`, and a vertical one never ends as a horizontal swipe. Pulling back
 * more than the tap slop from the furthest point cancels a vertical swipe. The axis locks only
 * under an element with a vertical handler, and the press that ends a drag locked vertical is
 * dropped. When a native scroll claims the touch, RN cancels the gesture.
 */
export interface Gestures {
  readonly touchStart: (node: HostElement, touch: TouchPoint) => void
  readonly touchMove: (touch: TouchPoint) => void
  readonly touchEnd: () => void
  readonly touchCancel: () => void
  readonly pressIn: () => void
  readonly press: (node: HostNode, event: 'press' | 'longPress', origin?: TouchPoint) => boolean
}

export interface HostTree {
  readonly host: Renderer.Host<HostNode>
  /** Where `Renderer.mount` places the app. */
  readonly container: HostElement
  /** How many commits have run. */
  readonly commits: () => number
  /** Calls `listener` after every commit. Returns the unsubscribe. */
  readonly onCommit: (listener: () => void) => () => void
  /** Calls `listener` whenever `node` gets a new `view`. Returns the unsubscribe. */
  readonly watch: (node: HostNode, listener: () => void) => () => void
  /**
   * Gives `event` to the innermost element from `node` up with a handler for it, as effect/ui
   * hosts do, and returns whether the handler produced a message. A node no longer under the
   * container gets nothing.
   */
  readonly fire: (node: HostNode, event: string, payload?: unknown) => boolean
  readonly gestures: Gestures
}

const emptyEvents: ReadonlySet<string> = new Set()

const emptyView: ElementView = { props: {}, children: [], events: emptyEvents }

export const makeHostTree = (): HostTree => {
  let ids = 0
  let commits = 0
  const dirty = new Set<HostNode>()
  // Inputs and switches that sent a change: they show the committed value again after it,
  // whether or not the Model took the edit.
  const settling = new Set<HostElement>()
  const watchers = new WeakMap<HostNode, Set<() => void>>()
  const commitListeners = new Set<() => void>()

  const element = (tag: Tag | 'root'): HostElement => ({
    _tag: 'Element',
    id: ids++,
    tag,
    parent: undefined,
    props: {},
    children: [],
    events: undefined,
    view: emptyView,
    instance: undefined,
  })

  const container = element('root')

  const notify = (node: HostNode): void => {
    const listeners = watchers.get(node)
    if (listeners === undefined) return
    for (const listener of Array.from(listeners)) listener()
  }

  const publish = (node: HostNode): void => {
    if (node._tag === 'Text') {
      node.view = node.text
      return
    }
    const names = node.events === undefined ? emptyEvents : new Set(Object.keys(node.events.handlers))
    node.view = { props: { ...node.props }, children: node.children.slice(), events: names }
  }

  // A new identity for the same committed state, so a watcher re-reads it.
  const republish = (node: HostElement): void => {
    node.view = { ...node.view }
  }

  const write = (node: HostElement, name: string, value: unknown): void => {
    if (value === undefined) {
      if (!(name in node.props)) return
      delete node.props[name]
    } else {
      if (node.props[name] === value) return
      node.props[name] = value
    }
    dirty.add(node)
  }

  const detach = (node: HostNode): void => {
    const parent = node.parent
    if (parent === undefined) return
    const index = parent.children.indexOf(node)
    if (index >= 0) parent.children.splice(index, 1)
    node.parent = undefined
    dirty.add(parent)
  }

  const sameNames = (
    names: ReadonlySet<string>,
    handlers: Readonly<Record<string, unknown>>,
  ): boolean => {
    let count = 0
    for (const name in handlers) {
      if (!names.has(name)) return false
      count++
    }
    return count === names.size
  }

  const commit = (): void => {
    commits++
    const changed = new Set<HostNode>()
    for (const node of dirty) {
      publish(node)
      changed.add(node)
    }
    dirty.clear()
    for (const node of settling) {
      if (!changed.has(node)) {
        republish(node)
        changed.add(node)
      }
    }
    settling.clear()
    for (const node of changed) notify(node)
    for (const listener of Array.from(commitListeners)) listener()
  }

  // A change the Model ignored, or answered with its current Model, schedules no flush.
  // Runs after the flush a change did schedule, which was queued first and clears `settling`.
  const settleUncommitted = (): void => {
    if (settling.size === 0) return
    const nodes = Array.from(settling)
    settling.clear()
    for (const node of nodes) {
      republish(node)
      notify(node)
    }
  }

  const fire = (node: HostNode, event: string, payload?: unknown): boolean => {
    const path: Array<HostNode> = []
    let at: HostNode | undefined = node
    while (at !== undefined && at !== container) {
      path.push(at)
      at = at.parent
    }
    // Detached, such as an input that blurs as it unmounts: the Model must not hear it.
    if (at !== container) return false
    let produced = false
    for (const step of path) {
      const events = step._tag === 'Element' ? step.events : undefined
      const handler = events?.handlers[event]
      if (events === undefined || handler === undefined) continue
      produced = events.dispatch(event, handler, payload)
      break
    }
    if (event === 'change' && node._tag === 'Element') {
      if (produced) {
        settling.add(node)
        queueMicrotask(settleUncommitted)
      } else {
        republish(node)
        notify(node)
      }
    }
    return produced
  }

  let gesture:
    | {
        readonly node: HostElement
        readonly origin: TouchPoint
        dx: number
        dy: number
        axis: 'horizontal' | 'vertical' | 'pending'
        down: number
        up: number
      }
    | undefined
  let dragged = false

  const handlesVertical = (node: HostElement): boolean => {
    for (let at: HostElement | undefined = node; at !== undefined; at = at.parent)
      if (verticalEvents.some((event) => at?.events?.handlers[event] !== undefined)) return true
    return false
  }

  const gestures: Gestures = {
    touchStart: (node, touch) => {
      if (gesture?.origin === touch) return
      gesture = { node, origin: touch, dx: 0, dy: 0, axis: 'pending', down: 0, up: 0 }
      dragged = false
    },
    touchMove: (touch) => {
      if (gesture === undefined) return
      gesture.dx = touch.pageX - gesture.origin.pageX
      gesture.dy = touch.pageY - gesture.origin.pageY
      gesture.down = Math.max(gesture.down, gesture.dy)
      gesture.up = Math.max(gesture.up, -gesture.dy)
      if (isDrag(gesture.dx, gesture.dy)) dragged = true
      // Only a vertical handler on the path locks the axis, so a row with only horizontal
      // swipes keeps deciding from where the finger ends, as before vertical swipes existed.
      if (gesture.axis === 'pending' && handlesVertical(gesture.node)) {
        gesture.axis = axisOf(gesture.dx, gesture.dy)
        if (gesture.axis === 'vertical') dragged = true
      }
    },
    touchEnd: () => {
      if (gesture === undefined) return
      const { node, dx, dy, axis, down, up } = gesture
      gesture = undefined
      if (axis === 'vertical') {
        const swipe = verticalSwipeOf(dx, dy)
        const reversed = (dy < 0 ? up + dy : down - dy) > dragSlop
        if (swipe !== undefined && !reversed) fire(node, swipe)
        return
      }
      const swipe = swipeOf(dx, dy)
      if (swipe !== undefined) fire(node, swipe)
    },
    touchCancel: () => {
      gesture = undefined
    },
    pressIn: () => {
      dragged = false
    },
    press: (node, event, origin) => (dragged ? false : fire(node, event, origin)),
  }

  const host: Renderer.Host<HostNode> = {
    createElement(tag) {
      if (!tagSet.has(tag)) {
        throw new Error(`The native host has no "${tag}" element. Use one of: ${tags.join(', ')}.`)
      }
      const node = element(tag as Tag)
      dirty.add(node)
      return node
    },
    createText(text) {
      const node: HostText = { _tag: 'Text', id: ids++, text, parent: undefined, view: text }
      return node
    },
    setText(node, text) {
      const target = node as HostText
      if (target.text === text) return
      target.text = text
      dirty.add(target)
    },
    // Native views have no attributes: an attribute is a prop of the same name, and `class`
    // is Uniwind's `className`.
    setAttr(node, name, value) {
      write(node as HostElement, name === 'class' ? 'className' : name, value)
    },
    setProp(node, name, value) {
      write(node as HostElement, name, value)
    },
    insertBefore(parent, node, ref) {
      const into = parent as HostElement
      detach(node)
      const index = ref === undefined ? -1 : into.children.indexOf(ref)
      into.children.splice(index < 0 ? into.children.length : index, 0, node)
      node.parent = into
      dirty.add(into)
    },
    remove(node) {
      detach(node)
    },
    removeChildren(parent, nodes) {
      for (const node of nodes) detach(node)
      dirty.add(parent as HostElement)
    },
    parentOf: (node) => node.parent,
    nextOf(node) {
      const parent = node.parent
      if (parent === undefined) return undefined
      return parent.children[parent.children.indexOf(node) + 1]
    },
    // The renderer calls this whenever the handler records change, which is every render of
    // an element with inline handlers. React only needs to hear about it when the set of
    // events does, since a callback reads the latest handlers when it fires.
    setEvents(node, handlers, dispatch, options) {
      const target = node as HostElement
      const empty = Object.keys(handlers).length === 0
      target.events = empty ? undefined : { handlers, dispatch, options }
      if (!sameNames(target.view.events, handlers)) dirty.add(target)
    },
    elements: 'any',
    // Typed text and switch flips live in React until the commit after their change event,
    // so the tree only ever holds what the Model said.
    controlled: new Set(),
    runsMounts: true,
    commit,
  }

  return {
    host,
    container,
    commits: () => commits,
    onCommit: (listener) => {
      commitListeners.add(listener)
      return () => {
        commitListeners.delete(listener)
      }
    },
    watch: (node, listener) => {
      let listeners = watchers.get(node)
      if (listeners === undefined) watchers.set(node, (listeners = new Set()))
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    fire,
    gestures,
  }
}

/** The part of an RN touch event the gestures read. */
interface TouchEvent {
  readonly nativeEvent: TouchPoint
}

/** The part of an RN submit event an input reads. */
interface SubmitEvent {
  readonly nativeEvent: { readonly text: string }
}

const hasAny = (view: ElementView, events: ReadonlyArray<string>): boolean =>
  events.some((event) => view.events.has(event))

const pressProps = (tree: HostTree, node: HostElement, view: ElementView) => ({
  onPressIn: tree.gestures.pressIn,
  onPress: () => tree.gestures.press(node, 'press'),
  // Only with a handler: an `onLongPress` makes a long hold stop being a press.
  ...(view.events.has('longPress')
    ? {
        onLongPress: (event?: {
          nativeEvent: TouchPoint & { locationX: number; locationY: number }
        }) => {
          const e = event?.nativeEvent
          return tree.gestures.press(
            node,
            'longPress',
            e && { pageX: e.pageX - e.locationX, pageY: e.pageY - e.locationY },
          )
        },
      }
    : {}),
})

const swipeProps = (tree: HostTree, node: HostElement, view: ElementView) =>
  hasAny(view, ['swipeLeft', 'swipeRight', ...verticalEvents])
    ? {
        onTouchStart: (event: TouchEvent) => tree.gestures.touchStart(node, event.nativeEvent),
        onTouchMove: (event: TouchEvent) => tree.gestures.touchMove(event.nativeEvent),
        onTouchEnd: tree.gestures.touchEnd,
        onTouchCancel: tree.gestures.touchCancel,
      }
    : {}

/**
 * The props an element's React Native component gets: the element's own props, which are
 * plain RN props (`className` through Uniwind included), with the defaults and the callbacks
 * that turn RN events into effect/ui events.
 *
 * Events: `press` and `longPress` (press, and text with a press handler), `change` with the
 * raw string or boolean (input, switch), `submit` with the text, `focus` and `blur` (input),
 * `point` (local coordinates on move and release), `settled` (vertical scroll offset),
 * `close` (modal, Android's back button included), `swipeLeft`, `swipeRight`, `swipeUp` and
 * `swipeDown` (view, press).
 */
export const nativeProps = (
  tree: HostTree,
  node: HostElement,
  view: ElementView,
): Readonly<Record<string, unknown>> => {
  const props = view.props
  switch (node.tag) {
    case 'safe':
    case 'view':
      if (view.events.has('point')) {
        const point =
          (released: boolean) =>
          ({ nativeEvent: e }: { nativeEvent: { locationX: number; locationY: number } }) =>
            tree.fire(node, 'point', { x: e.locationX, y: e.locationY, released })
        return {
          ...props,
          ...swipeProps(tree, node, view),
          onStartShouldSetResponder: () => true,
          onResponderMove: point(false),
          onResponderRelease: point(true),
        }
      }
      return { ...props, ...swipeProps(tree, node, view) }
    case 'text':
      // A text with `onPress` takes the touch from a press around it, so only with a handler.
      return hasAny(view, ['press', 'longPress'])
        ? { ...props, ...pressProps(tree, node, view) }
        : props
    case 'press':
      return {
        accessibilityRole: 'button',
        ...props,
        ...pressProps(tree, node, view),
        ...swipeProps(tree, node, view),
      }
    case 'input':
      return {
        ...props,
        onChangeText: (text: string) => tree.fire(node, 'change', text),
        onSubmitEditing: (event: SubmitEvent) => tree.fire(node, 'submit', event.nativeEvent.text),
        onFocus: () => tree.fire(node, 'focus'),
        onBlur: () => tree.fire(node, 'blur'),
      }
    case 'switch': {
      // Uniwind types a switch's `className` as `never`: its colours have their own props.
      const { className: _className, ...rest } = props
      return { ...rest, onValueChange: (value: boolean) => tree.fire(node, 'change', value) }
    }
    case 'scroll':
      if (view.events.has('settled'))
        return {
          ...props,
          keyboardShouldPersistTaps: 'handled',
          onMomentumScrollEnd: ({
            nativeEvent: e,
          }: {
            nativeEvent: { contentOffset: { y: number } }
          }) => tree.fire(node, 'settled', e.contentOffset.y),
          onScrollEndDrag: ({
            nativeEvent: e,
          }: {
            nativeEvent: {
              contentOffset: { y: number }
              targetContentOffset?: { y: number }
              velocity?: { y: number }
            }
          }) => {
            if (e.targetContentOffset) tree.fire(node, 'settled', e.targetContentOffset.y)
            else if (!e.velocity?.y) tree.fire(node, 'settled', e.contentOffset.y)
          },
        }
      // Without it, the first tap on a button while the keyboard is up only hides the keyboard.
      return { keyboardShouldPersistTaps: 'handled', ...props }
    case 'modal':
      return { ...props, onRequestClose: () => tree.fire(node, 'close') }
    case 'image':
      return typeof props.source === 'string' ? { ...props, source: { uri: props.source } } : props
    case 'icon': {
      const { name: _name, ...rest } = props
      return rest.accessibilityLabel === undefined
        ? rest
        : { accessible: true, accessibilityRole: 'image', ...rest }
    }
    case 'keyboard':
    case 'root':
      return props
  }
}
