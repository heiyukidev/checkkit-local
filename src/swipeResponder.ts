import type { TouchPoint } from './hostTree'
import { horizontalIntent } from './swipe'

interface Drag {
  begin: (x: number) => boolean
  lock?: (locked: boolean) => void
  move: (dx: number) => void
  end: (dx: number, cancelled: boolean) => void
}

type Touch = { nativeEvent: TouchPoint & { touches: readonly unknown[] } }

// A render may replace the handlers while a thumb is down. Keep the granted
// drag and its original horizontal coordinate until that touch ends.
export function swipeResponder() {
  let origin: TouchPoint | undefined
  let active: Drag | undefined
  function finish(e: Touch, cancelled: boolean) {
    const current = active
    const start = origin
    active = undefined
    origin = undefined
    if (!current || !start) return
    current.lock?.(false)
    current.end(e.nativeEvent.pageX - start.pageX, cancelled)
  }
  return (drag: Drag) => ({
    onStartShouldSetResponderCapture(e: Touch) {
      if (!active) origin = e.nativeEvent
      return false
    },
    onMoveShouldSetResponderCapture(e: Touch) {
      if (!origin || active) return false
      const axis = horizontalIntent(origin, e.nativeEvent)
      if (axis === 'vertical' || e.nativeEvent.touches.length !== 1) origin = undefined
      return axis === 'horizontal' && !!origin && drag.begin(origin.pageX)
    },
    onResponderGrant(e: Touch) {
      if (!origin) return false
      active = drag
      drag.lock?.(true)
      drag.move(e.nativeEvent.pageX - origin.pageX)
      // React Native only blocks interception by Android parents for a true return.
      return !!drag.lock
    },
    onResponderMove(e: Touch) {
      if (origin) active?.move(e.nativeEvent.pageX - origin.pageX)
    },
    onResponderRelease: (e: Touch) => finish(e, false),
    onResponderTerminate: (e: Touch) => finish(e, true),
    // RN can issue a provisional grant before the previous responder refuses the transfer.
    onResponderReject: (e: Touch) => finish(e, true),
    onResponderTerminationRequest: () => false,
  })
}
