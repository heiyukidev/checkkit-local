import { expect, it, vi } from 'vitest'
import { drawerEdge, drawerRelease, drawerWidth, rowRelease } from './swipe'
import { swipeResponder } from './swipeResponder'

const touch = (pageX: number, pageY = 400) => ({ nativeEvent: { pageX, pageY, touches: [{}] } })

function row() {
  const lock = vi.fn()
  const move = vi.fn()
  const end = vi.fn((dx: number, cancelled: boolean) => (cancelled ? 'close' : rowRelease(dx, 352)))
  const render = swipeResponder()
  const events = () => render({ begin: () => true, lock, move, end })
  const start = events()
  expect(start.onStartShouldSetResponderCapture(touch(170))).toBe(false)
  const grant = (x: number) => {
    expect(start.onMoveShouldSetResponderCapture(touch(x))).toBe(true)
    expect(lock).not.toHaveBeenCalled()
    expect(start.onResponderGrant(touch(x))).toBe(true)
    expect(lock.mock.calls).toEqual([[true]])
    return events() // scrollEnabled changing rerenders the list
  }
  return { start, grant, lock, move, end }
}

it.each([-1, 1])('keeps the row through an upward turn in direction %i', (direction) => {
  const { grant, lock, move, end } = row()
  const x = 170 + direction * 110
  const drag = grant(x)
  drag.onResponderMove(touch(x, 212))
  expect(drag.onResponderTerminationRequest()).toBe(false)
  expect(move).toHaveBeenLastCalledWith(direction * 110)
  expect(lock.mock.calls).toEqual([[true]])
  drag.onResponderRelease(touch(x, 212))
  expect(lock.mock.calls).toEqual([[true], [false]])
  expect(end).toHaveReturnedWith(direction < 0 ? 'left' : 'right')
})

it.each([-1, 1])(
  'closes below 30% even after passing it and turning upward in direction %i',
  (direction) => {
    const { grant, lock, end } = row()
    const drag = grant(170 + direction * 110)
    const x = 170 + direction * 87
    drag.onResponderMove(touch(x, 212))
    expect(lock.mock.calls).toEqual([[true]])
    drag.onResponderRelease(touch(x, 212))
    expect(end).toHaveReturnedWith('close')
    expect(lock.mock.calls).toEqual([[true], [false]])
  },
)

it('leaves a vertical-first scroll alone even if it then turns sideways', () => {
  const { start, lock } = row()
  expect(start.onMoveShouldSetResponderCapture(touch(169, 380))).toBe(false)
  expect(start.onMoveShouldSetResponderCapture(touch(300, 380))).toBe(false)
  expect(lock).not.toHaveBeenCalled()
})

it('lets the thumb reverse back to the start after drifting down', () => {
  const { grant, lock, end } = row()
  const drag = grant(255)
  drag.onResponderMove(touch(255, 550))
  drag.onResponderRelease(touch(171, 550))
  expect(end).toHaveReturnedWith('close')
  expect(lock.mock.calls).toEqual([[true], [false]])
})

it.each(['onResponderReject', 'onResponderTerminate'] as const)(
  'unlocks once on %s without committing a full pull',
  (cancel) => {
    const { grant, lock, end } = row()
    const drag = grant(260)
    drag.onResponderMove(touch(430, 250))
    drag[cancel](touch(430, 250))
    drag.onResponderRelease(touch(430, 250))
    expect(lock.mock.calls).toEqual([[true], [false]])
    expect(end).toHaveBeenCalledOnce()
    expect(end).toHaveReturnedWith('close')
  },
)

it('does not request the native scroll lock for a page', () => {
  const end = vi.fn()
  const drag = swipeResponder()({ begin: () => true, move: vi.fn(), end })
  drag.onStartShouldSetResponderCapture(touch(5))
  expect(drag.onMoveShouldSetResponderCapture(touch(100))).toBe(true)
  expect(drag.onResponderGrant(touch(100))).toBe(false)
  drag.onResponderRelease(touch(200))
  expect(end).toHaveBeenCalledWith(195, false)
})

it.each([-1, 1])('preserves a full swipe in direction %i through a vertical turn', (direction) => {
  const { grant, lock, end } = row()
  const x = 170 + direction * 240
  const drag = grant(170 + direction * 30)
  drag.onResponderMove(touch(x, 210))
  drag.onResponderRelease(touch(x, 200))
  expect(end).toHaveReturnedWith(direction < 0 ? 'swipeLeft' : 'swipeRight')
  expect(lock.mock.calls).toEqual([[true], [false]])
})

it.each([false, true])('uses the original drawer state through a vertical turn (open=%s)', (open) => {
  const x = open ? 285 : 15
  const direction = open ? -1 : 1
  for (const [distance, cancel, expected] of [
    [110, false, !open],
    [75, false, open],
    [110, true, open],
  ] as const) {
    const lock = vi.fn()
    const result = vi.fn()
    const respond = swipeResponder()
    const render = (shown: boolean) =>
      respond({
        begin: (from) => shown || from <= drawerEdge,
        lock,
        move: vi.fn(),
        end: (dx, cancelled) =>
          result(cancelled ? shown : drawerRelease(dx, drawerWidth(384, 2.8125), shown)),
      })
    const start = render(open)
    start.onStartShouldSetResponderCapture(touch(x))
    const pull = touch(x + direction * 120)
    expect(start.onMoveShouldSetResponderCapture(pull)).toBe(true)
    expect(start.onResponderGrant(pull)).toBe(true)
    // The drawer mounts as soon as the edge pull starts.
    const mounted = render(true)
    const turn = touch(x + direction * distance, 190)
    mounted.onResponderMove(turn)
    expect(mounted.onResponderTerminationRequest()).toBe(false)
    expect(lock.mock.calls).toEqual([[true]])
    if (cancel) mounted.onResponderTerminate(turn)
    else mounted.onResponderRelease(turn)
    expect(result.mock.calls).toEqual([[expected]])
    expect(lock.mock.calls).toEqual([[true], [false]])
  }
})
