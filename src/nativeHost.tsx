/**
 * effect/ui's native host: the tree in `hostTree.ts`, drawn with React Native components.
 *
 * `makeNativeHost()` gives the `host` and `container` to mount into with `Renderer.mount`,
 * and `Surface`, the React component that draws what the renderer has committed. Every
 * host node is drawn by one memoized component keyed by the node's id, which watches only
 * its own node, so a commit re-renders the nodes it touched and keeps every other one,
 * native views and focus included.
 *
 * Core components come from `react-native`: Uniwind's Metro resolver swaps in its wrapped
 * versions, so `className` works on them. Icons are wrapped here with `withUniwind`.
 */
import * as icons from './glyphs'
import { DrawerDragging, DrawerSurface, FullSwipe, SwipePage, SwipeRow } from './nativeSwipes'
import type { SwipeWidths } from './swipe'
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useState,
  useRef,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  type GestureResponderEvent,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { withUniwind } from 'uniwind'
import type { Renderer } from 'effect/ui'
import {
  type ElementView,
  type HostElement,
  type HostNode,
  type HostText,
  type HostTree,
  makeHostTree,
  nativeProps,
} from './hostTree'

export { tags, type HostElement, type HostNode, type HostText, type Tag } from './hostTree'

export interface NativeHost {
  readonly host: Renderer.Host<HostNode>
  readonly container: HostElement
  /** Draws the committed tree. Render it once, inside the app's safe-area and theme wrappers. */
  readonly Surface: () => ReactNode
}

export const makeNativeHost = (): NativeHost => {
  const tree = makeHostTree()
  const Surface = () => {
    useSyncExternalStore(tree.onCommit, tree.commits)
    return (
      <TreeContext.Provider value={tree}>
        {drawChildren(tree.container.view.children, false)}
      </TreeContext.Provider>
    )
  }
  return { host: tree.host, container: tree.container, Surface }
}

const TreeContext = createContext<HostTree | undefined>(undefined)

const useTree = (): HostTree => {
  const tree = useContext(TreeContext)
  if (tree === undefined) throw new Error("A host node was drawn outside the native host's Surface.")
  return tree
}

/** The node's committed view, re-rendering when a commit replaces it. */
const useView = <Node extends HostNode>(tree: HostTree, node: Node): Node['view'] => {
  const subscribe = useCallback((listener: () => void) => tree.watch(node, listener), [tree, node])
  return useSyncExternalStore(subscribe, () => node.view)
}

const drawChildren = (children: ReadonlyArray<HostNode>, inText: boolean): ReactNode =>
  children.map((child) =>
    child._tag === 'Text' ? (
      <TextLeaf key={child.id} node={child} inText={inText} />
    ) : (
      <ElementNode key={child.id} node={child} inText={inText} />
    ),
  )

const TextLeaf = memo(function TextLeaf({
  node,
  inText,
}: {
  readonly node: HostText
  readonly inText: boolean
}) {
  const text = useView(useTree(), node)
  // React Native draws a bare string only inside a <Text>.
  if (inText) return text
  return text === '' ? null : <Text>{text}</Text>
})

const ElementNode = memo(function ElementNode({
  node,
  inText,
}: {
  readonly node: HostElement
  readonly inText: boolean
}) {
  const tree = useTree()
  const view = useView(tree, node)
  const instanceRef = useCallback(
    (instance: unknown) => {
      node.instance = instance ?? undefined
    },
    [node],
  )
  const Draw = draw[node.tag]
  return <Draw tree={tree} node={node} view={view} inText={inText} instanceRef={instanceRef} />
})

interface DrawProps {
  readonly tree: HostTree
  readonly node: HostElement
  readonly view: ElementView
  readonly inText: boolean
  /** Keeps the mounted native component on `node.instance`, for `onMount` work that needs it. */
  readonly instanceRef: (instance: unknown) => void
}

type Props = Record<string, any>

const propsOf = ({ tree, node, view }: DrawProps): Props => nativeProps(tree, node, view)

const children = (view: ElementView, inText = false): ReactNode => drawChildren(view.children, inText)

/**
 * A controlled input keeps what the person typed until the renderer commits, because the
 * renderer flushes a microtask after the keystroke and TextInput would put the old value
 * back first. The draft is dropped for the committed value whenever the node's view is
 * replaced: the host replaces it after every change event, so an edit the Model refused
 * reverts and an accepted one stays.
 */
const useDraft = <A,>(
  node: HostElement,
  view: ElementView,
  committed: A,
): readonly [A, (next: A) => void] => {
  const [draft, setDraft] = useState({ seen: view, value: committed })
  if (draft.seen !== view) setDraft({ seen: view, value: committed })
  // Read before the change event fires, since the host may replace the view inside it.
  const keep = useCallback((next: A) => setDraft({ seen: node.view, value: next }), [node])
  return [draft.seen === view ? draft.value : committed, keep]
}

// Android creates a separate window for a modal. Request focus once it owns input.
const ModalReady = createContext(true)
const ModalNode = (d: DrawProps) => {
  const [shown, setShown] = useState(Platform.OS !== 'android')
  return (
    <Modal ref={d.instanceRef} {...propsOf(d)} onShow={() => setShown(true)}>
      <ModalReady.Provider value={shown}>{children(d.view)}</ModalReady.Provider>
    </Modal>
  )
}

const KeyboardNode = (d: DrawProps) => {
  const { bottom } = useSafeAreaInsets()
  const { insetColor, ...props } = propsOf(d)
  const [visible, setVisible] = useState(() => Keyboard.isVisible())
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setVisible(true))
    const hide = Keyboard.addListener('keyboardDidHide', () => setVisible(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return (
    <KeyboardAvoidingView ref={d.instanceRef} behavior="padding" {...props}>
      {children(d.view)}
      {!visible && <View style={{ height: bottom, backgroundColor: insetColor }} />}
    </KeyboardAvoidingView>
  )
}

const Input = (draw: DrawProps) => {
  const ready = useContext(ModalReady)
  const props = propsOf(draw)
  // The iOS single-line native control can discard the tail of a rapid burst
  // while React commits the previous characters. Keep Return and line count
  // but use the same native text view as the notes editor.
  if (Platform.OS === 'ios' && !props.multiline && !props.secureTextEntry && !props.keyboardType) {
    props.multiline = true
    props.numberOfLines = 1
    props.submitBehavior ??= 'blurAndSubmit'
  }
  const focus = props.autoFocus === true && ready
  useEffect(() => {
    if (!focus || Platform.OS !== 'android') return
    // onShow can precede the Android dialog gaining window focus during its fade.
    const handle = setTimeout(
      () => (draw.node.instance as React.ElementRef<typeof TextInput> | undefined)?.focus(),
      180,
    )
    return () => clearTimeout(handle)
  }, [focus, draw.node])
  const controlled = typeof props.value === 'string'
  const [text, keep] = useDraft<string | undefined>(
    draw.node,
    draw.view,
    controlled ? props.value : undefined,
  )
  return (
    <TextInput
      ref={draw.instanceRef}
      {...props}
      autoFocus={focus && Platform.OS !== 'android'}
      value={controlled ? text : undefined}
      onChangeText={(next: string) => {
        if (controlled) keep(next)
        props.onChangeText(next)
      }}
    />
  )
}

const SwitchNode = (draw: DrawProps) => {
  const props = propsOf(draw)
  const [value, keep] = useDraft(draw.node, draw.view, props.value === true)
  return (
    <Switch
      ref={draw.instanceRef}
      {...props}
      value={value}
      onValueChange={(next: boolean) => {
        keep(next)
        props.onValueChange(next)
      }}
    />
  )
}

type IconComponent = (props: Props) => ReactNode

const library = icons as unknown as Readonly<
  Record<string, Parameters<typeof withUniwind>[0] | undefined>
>
const drawnIcons = new Map<string, IconComponent | null>()

/** A Lucide icon from `glyphs.ts` by its PascalCase name, wrapped once so `className` and `colorClassName` work. */
const iconFor = (name: string): IconComponent | null => {
  const known = drawnIcons.get(name)
  if (known !== undefined) return known
  const icon = library[name]
  if (icon === undefined && __DEV__) {
    console.warn(
      `No icon named "${name}" in src/glyphs.ts. Export it there by its PascalCase Lucide name.`,
    )
  }
  const drawn = icon === undefined ? null : (withUniwind(icon) as IconComponent)
  drawnIcons.set(name, drawn)
  return drawn
}

const Icon = (draw: DrawProps) => {
  const name = draw.view.props.name
  const Drawn = typeof name === 'string' ? iconFor(name) : null
  return Drawn === null ? null : <Drawn ref={draw.instanceRef} {...propsOf(draw)} />
}

const HoldingRow = createContext<{ current: boolean }>({ current: false })
// Each holder locks the list independently, so one holder's release leaves another's lock in place.
const ScrollLock = createContext<(owner: object, locked: boolean) => void>(() => {})
function useScrollLock() {
  const lock = useContext(ScrollLock)
  const [owner] = useState(() => ({}))
  useEffect(() => () => lock(owner, false), [lock, owner])
  return useCallback((locked: boolean) => lock(owner, locked), [lock, owner])
}
// A pull at the top fires `refresh` with the clock and shows the spinner briefly: the
// Effect UI answers synchronously, so nothing remains to wait for.
function Scroll(d: DrawProps) {
  const [rowLocked, setLocked] = useState(false)
  const drawerDragging = useContext(DrawerDragging)
  const locked = drawerDragging || rowLocked
  const [lock] = useState(() => {
    const owners = new Set<object>()
    return (owner: object, on: boolean) => {
      if (on) owners.add(owner)
      else if (!owners.delete(owner)) return
      setLocked(owners.size > 0)
    }
  })
  const [refreshing, setRefreshing] = useState(false)
  const { refreshLabel, refreshColor, refreshBackground, ...props } = propsOf(d)
  useEffect(() => {
    if (!refreshing) return
    const timer = setTimeout(() => setRefreshing(false), 600)
    return () => clearTimeout(timer)
  }, [refreshing])
  const refreshControl = d.view.events.has('refresh') ? (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true)
        d.tree.fire(d.node, 'refresh', Date.now())
      }}
      enabled={!locked}
      colors={refreshColor ? [refreshColor] : undefined}
      tintColor={refreshColor}
      progressBackgroundColor={refreshBackground}
      accessibilityLabel={refreshLabel ?? 'Refresh'}
    />
  ) : undefined
  return (
    <ScrollLock.Provider value={lock}>
      <ScrollView
        ref={d.instanceRef}
        {...props}
        refreshControl={refreshControl}
        scrollEnabled={!locked && props.scrollEnabled !== false}
      >
        {children(d.view)}
      </ScrollView>
    </ScrollLock.Provider>
  )
}

// A short swipe still belongs to the row. A hold reserves the touch for dragging
// until release, when the Effect UI receives a single edit or a context-menu request.
function Draggable(d: DrawProps) {
  const lock = useScrollLock()
  const holding = useContext(HoldingRow)
  const start = useRef<{ x: number; y: number } | null>(null)
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null)
  const props = propsOf(d)
  useEffect(
    () => () => {
      if (start.current) holding.current = false
    },
    [holding],
  )
  const delta = ({ nativeEvent: e }: GestureResponderEvent) =>
    start.current && {
      dx: e.pageX - start.current.x,
      dy: e.pageY - start.current.y,
    }
  function cancel() {
    start.current = null
    holding.current = false
    lock(false)
    setOffset(null)
  }
  return (
    <Pressable
      ref={d.instanceRef}
      {...props}
      style={[
        props.style,
        offset && {
          zIndex: 5,
          opacity: 0.85,
          transform: [{ translateX: offset.dx }, { translateY: offset.dy }],
        },
      ]}
      delayLongPress={320}
      onLongPress={({ nativeEvent: e }) => {
        d.tree.gestures.touchCancel()
        start.current = { x: e.pageX, y: e.pageY }
        holding.current = true
        lock(true)
        setOffset({ dx: 0, dy: 0 })
      }}
      onTouchMove={(e) => {
        if (start.current) setOffset(delta(e))
      }}
      onTouchCancel={cancel}
      onTouchEnd={(e) => {
        const drop = delta(e)
        if (!drop) return
        cancel()
        if (Math.hypot(drop.dx, drop.dy) < 10) d.tree.fire(d.node, 'longPress')
        else d.tree.fire(d.node, 'drag', drop)
      }}
    >
      {children(d.view)}
    </Pressable>
  )
}

function slot(view: ElementView, name?: 'swipe-right' | 'swipe-left' | 'drawer') {
  return drawChildren(
    view.children.filter(
      (child) => (child._tag === 'Element' ? child.view.props.slot : undefined) === name,
    ),
    false,
  )
}

function Actions(d: DrawProps) {
  const { swipeActions, swipeWidths, ...props } = d.view.props
  const held = useRef(false)
  const lock = useScrollLock()
  return (
    <HoldingRow.Provider value={held}>
      <SwipeRow
        lock={lock}
        widths={swipeWidths as SwipeWidths | undefined}
        fire={(event) => d.tree.fire(d.node, event)}
        claim={d.tree.gestures.touchCancel}
        held={() => held.current}
        right={slot(d.view, 'swipe-right')}
        left={slot(d.view, 'swipe-left')}
      >
        <View ref={d.instanceRef} {...props}>
          {slot(d.view)}
        </View>
      </SwipeRow>
    </HoldingRow.Provider>
  )
}

function SwipeTray(d: DrawProps) {
  const full = useContext(FullSwipe)
  const { slot: _slot, primary, ...props } = propsOf(d)
  const nodes = d.view.children
  return (
    <View ref={d.instanceRef} {...props}>
      {drawChildren(full ? nodes.slice(primary, primary + 1) : nodes, false)}
    </View>
  )
}

function ViewNode(d: DrawProps) {
  const { drawerOpen, scrim, ...props } = d.view.props
  if (typeof drawerOpen === 'boolean') {
    return (
      <DrawerSurface
        open={drawerOpen}
        enabled={d.view.events.has('swipeRight')}
        fire={(event) => {
          d.tree.gestures.touchCancel()
          d.tree.fire(d.node, event)
        }}
        panel={slot(d.view, 'drawer')}
        scrim={String(scrim)}
      >
        <View ref={d.instanceRef} {...props}>
          {slot(d.view)}
        </View>
      </DrawerSurface>
    )
  }
  if (props.swipeActions) return <Actions {...d} />
  if (props.pageSwipe) {
    const { pageSwipe, ...page } = props
    return (
      <View ref={d.instanceRef} {...page}>
        <SwipePage
          events={d.view.events}
          fire={(event) => {
            d.tree.gestures.touchCancel()
            d.tree.fire(d.node, event)
          }}
        >
          {children(d.view)}
        </SwipePage>
      </View>
    )
  }
  if (typeof props.primary === 'number') return <SwipeTray {...d} />
  const { slot: _slot, ...native } = propsOf(d)
  return (
    <View ref={d.instanceRef} {...native}>
      {children(d.view)}
    </View>
  )
}

const draw: Record<HostElement['tag'], (props: DrawProps) => ReactNode> = {
  root: ({ view }) => children(view),
  safe: (d) => (
    <SafeAreaView ref={d.instanceRef} {...propsOf(d)}>
      {children(d.view)}
    </SafeAreaView>
  ),
  view: ViewNode,
  text: (d) => (
    <Text ref={d.instanceRef} {...propsOf(d)}>
      {children(d.view, true)}
    </Text>
  ),
  press: (d) =>
    d.view.events.has('drag') ? (
      <Draggable {...d} />
    ) : (
      <Pressable ref={d.instanceRef} {...propsOf(d)}>
        {children(d.view)}
      </Pressable>
    ),
  scroll: Scroll,
  keyboard: KeyboardNode,
  modal: ModalNode,
  image: (d) => <Image ref={d.instanceRef} {...propsOf(d)} />,
  input: Input,
  switch: SwitchNode,
  icon: Icon,
}
