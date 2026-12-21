import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  drawerEdge,
  drawerWidth,
  drawerOffset,
  drawerRelease,
  railWidth,
  rowRelease,
  type SwipeSide,
  type SwipeWidths,
} from './swipe'
import { swipeDistance, type SwipeEvent, type TouchPoint } from './hostTree'
import { swipeResponder } from './swipeResponder'

interface OpenRow {
  close: () => void
  touch?: TouchPoint
}
const Exposed = createContext<{ current: OpenRow | null }>({ current: null })
// Both scroll views live inside the responder, including the panel that mounts mid-pull.
export const DrawerDragging = createContext(false)

interface SwipeProps {
  fire: (event: SwipeEvent) => void
  children: ReactNode
}

export function DrawerSurface({
  open,
  enabled,
  scrim,
  panel,
  children,
  fire,
}: SwipeProps & {
  open: boolean
  enabled: boolean
  scrim: string
  panel: ReactNode
}) {
  const { width, scale } = useWindowDimensions()
  const panelWidth = drawerWidth(width, scale)
  const insets = useSafeAreaInsets()
  const exposed = useRef<OpenRow | null>(null)
  const [progress] = useState(() => new Animated.Value(0))
  const openedByDrag = useRef(false)
  const [dragging, setDragging] = useState(false)
  const settle = (show: boolean) => {
    Animated.timing(progress, { toValue: show ? 1 : 0, duration: 170, useNativeDriver: true }).start(
      ({ finished }) => {
        if (finished && !show) fire('swipeLeft')
      },
    )
  }
  useLayoutEffect(() => {
    if (!open) progress.setValue(0)
    else if (!openedByDrag.current) settle(true)
    openedByDrag.current = false
  }, [open, progress])
  const [respond] = useState(swipeResponder)
  const handlers = respond({
    begin: (x) => open || (enabled && x <= drawerEdge),
    lock(active) {
      setDragging(active)
      if (active && !open) {
        // Mount the panel without starting the menu button's open animation,
        // even if the thumb lifts before React commits the panel.
        openedByDrag.current = true
        fire('swipeRight')
      }
    },
    move(dx) {
      progress.setValue(drawerOffset(dx, panelWidth, open))
    },
    end(dx, cancelled) {
      settle(cancelled ? open : drawerRelease(dx, panelWidth, open))
    },
  })
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-panelWidth, 0],
  })
  return (
    <Exposed.Provider value={exposed}>
      <DrawerDragging.Provider value={dragging}>
        <View
          style={styles.fill}
          {...handlers}
          onTouchStart={(e) => {
            const previous = exposed.current
            if (previous && previous.touch !== e.nativeEvent) previous.close()
          }}
        >
          <View
            style={styles.fill}
            pointerEvents={open ? 'none' : 'auto'}
            accessibilityElementsHidden={open}
            importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
          >
            {children}
          </View>
          {open && (
            <View
              accessibilityViewIsModal
              style={[
                StyleSheet.absoluteFill,
                { top: -insets.top, bottom: -insets.bottom, left: -insets.left, right: -insets.right },
              ]}
            >
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: scrim, opacity: progress }]}
              />
              <Animated.View style={[styles.fill, { transform: [{ translateX }] }]}>
                {panel}
              </Animated.View>
            </View>
          )}
        </View>
      </DrawerDragging.Provider>
    </Exposed.Provider>
  )
}

export const FullSwipe = createContext(false)

/** Keep the tab bar still while the page follows a horizontal pull. */
export function SwipePage({ children, fire, events }: SwipeProps & { events: ReadonlySet<string> }) {
  const [offset] = useState(() => new Animated.Value(0))
  const { width } = useWindowDimensions()
  const direction = (dx: number) => (dx < 0 ? 'swipeLeft' : 'swipeRight')
  const [respond] = useState(swipeResponder)
  const handlers = respond({
    begin: () => events.has('swipeLeft') || events.has('swipeRight'),
    move(dx) {
      const limit = width * (events.has(direction(dx)) ? 0.55 : 0.09)
      offset.setValue(limit * Math.tanh(dx / limit))
    },
    end(dx, cancelled) {
      const event = direction(dx)
      if (!cancelled && Math.abs(dx) >= swipeDistance && events.has(event)) {
        fire(event)
        offset.setValue(-Math.sign(dx) * width * 0.24)
      }
      Animated.timing(offset, { toValue: 0, duration: 165, useNativeDriver: true }).start()
    },
  })
  return (
    <Animated.View
      {...handlers}
      style={{ flexGrow: 1, flexShrink: 1, transform: [{ translateX: offset }] }}
    >
      {children}
    </Animated.View>
  )
}

export function SwipeRow({
  children,
  fire,
  left,
  right,
  held,
  widths,
  claim,
  lock,
}: SwipeProps & {
  left: ReactNode
  right: ReactNode
  claim: () => void
  /** Holds the enclosing list still while this row owns a horizontal pull. */
  lock: (locked: boolean) => void
  held: () => boolean
  widths?: SwipeWidths
}) {
  const exposed = useContext(Exposed)
  const [offset] = useState(() => new Animated.Value(0))
  const [width, setWidth] = useState(0)
  const [side, setSide] = useState<SwipeSide>()
  const [full, setFull] = useState(false)
  const opened = useRef<SwipeSide | undefined>(undefined)
  const registration = useRef<OpenRow>({ close: () => {} })
  const settle = (next?: SwipeSide) => {
    if (next) setFull(false)
    opened.current = next
    if (next) exposed.current = registration.current
    else if (exposed.current === registration.current) exposed.current = null
    const toValue = next ? railWidth(next, width, widths) * (next === 'right' ? 1 : -1) : 0
    Animated.timing(offset, { toValue, duration: 135, useNativeDriver: false }).start(
      ({ finished }) => {
        if (finished) setSide(next)
      },
    )
  }
  useLayoutEffect(() => {
    registration.current.close = () => settle()
    return () => {
      if (exposed.current === registration.current) exposed.current = null
    }
  }, [exposed, width])
  const [respond] = useState(swipeResponder)
  const handlers = respond({
    begin: (x) => x > drawerEdge && width > 0 && !held(),
    lock,
    move(dx) {
      claim()
      const start = opened.current
      const value =
        start === 'right'
          ? Math.max(0, railWidth(start, width, widths) + dx)
          : start === 'left'
            ? Math.min(0, dx - railWidth(start, width, widths))
            : dx
      const release = rowRelease(dx, width, start)
      setFull(release === 'swipeRight' || release === 'swipeLeft')
      setSide(value >= 0 ? 'right' : 'left')
      offset.setValue(Math.min(width, Math.max(-width, value)))
    },
    end(dx, cancelled) {
      const next = cancelled ? opened.current : rowRelease(dx, width, opened.current)
      if (next === 'swipeRight' || next === 'swipeLeft') {
        settle()
        fire(next)
      } else settle(next === 'close' ? undefined : next)
    },
  })
  return (
    <View
      style={side && styles.clip}
      {...handlers}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onTouchStart={(e) => {
        registration.current.touch = e.nativeEvent
      }}
    >
      {side && (
        <Animated.View
          onTouchEnd={() => {
            if (opened.current) requestAnimationFrame(() => settle())
          }}
          style={[
            styles.rail,
            side === 'right'
              ? { left: 0, alignItems: 'flex-start' }
              : { right: 0, alignItems: 'flex-end' },
            {
              width: offset.interpolate({
                inputRange: [-width, 0, width],
                outputRange: [width, 0, width],
              }),
            },
          ]}
        >
          <FullSwipe.Provider value={full}>
            <View
              style={{ flex: 1, width: '100%', minWidth: full ? 60 : railWidth(side, width, widths) }}
            >
              {side === 'right' ? right : left}
            </View>
          </FullSwipe.Provider>
        </Animated.View>
      )}
      <Animated.View style={{ transform: [{ translateX: offset }] }}>
        {children}
        {side && (
          <Pressable
            accessibilityLabel="Close actions"
            onPress={() => settle()}
            style={StyleSheet.absoluteFill}
          />
        )}
      </Animated.View>
    </View>
  )
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  clip: { overflow: 'hidden' },
  rail: { position: 'absolute', overflow: 'hidden', top: 0, bottom: 0 },
})
