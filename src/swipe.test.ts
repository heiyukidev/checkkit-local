import { expect, it } from 'vitest'
import {
  drawerOffset,
  drawerRelease,
  drawerWidth,
  horizontalIntent,
  railWidth,
  rowRelease,
} from './swipe'

it('distinguishes the measured short and full A16 pulls and ignores a return to the start', () => {
  const width = 1080 / (450 / 160) - 32
  const short = 240 / (450 / 160)
  const full = 845 / (450 / 160)
  expect(rowRelease(short, width)).toBe('close')
  expect(rowRelease(-short, width)).toBe('close')
  expect(rowRelease(full, width)).toBe('swipeRight')
  expect(rowRelease(-full, width)).toBe('swipeLeft')
  expect(rowRelease(12, width)).toBe('close')
  expect(rowRelease(-12, width)).toBe('close')
  expect(rowRelease(200, 600)).toBe('right')
  expect(railWidth('left', width)).toBe(243)
  expect(railWidth('right', width)).toBe(108)
  expect(railWidth('left', 252)).toBe(156)
  const habit = { left: 109, right: 60 }
  expect(railWidth('left', width, habit)).toBe(109)
  expect(railWidth('right', width, habit)).toBe(60)
  expect(railWidth('left', 100, habit)).toBe(72)
  expect(rowRelease(-520 / (450 / 160), width)).toBe('left')
  expect(rowRelease(-273 / (450 / 160), width, 'left')).toBe('swipeLeft')
})

it('reveals actions at 30% of the measured row width on either side', () => {
  const a16 = 1080 / (450 / 160) - 32
  for (const width of [252, 328, a16, 600]) {
    const reveal = width * 0.3
    const below = reveal - 0.01
    expect(rowRelease(reveal, width)).toBe('right')
    expect(rowRelease(-reveal, width)).toBe('left')
    expect(rowRelease(below, width)).toBe('close')
    expect(rowRelease(-below, width)).toBe('close')
    expect(rowRelease(width * 0.64, width)).toBe('swipeRight')
    expect(rowRelease(-width * 0.64, width)).toBe('swipeLeft')
  }
  expect(rowRelease(105.6, a16)).toBe('right')
  expect(rowRelease(-105.6, a16)).toBe('left')
  expect(rowRelease(105.5, a16)).toBe('close')
  expect(rowRelease(-105.5, a16)).toBe('close')
})

it('tolerates float32 touch error only at the reveal boundary', () => {
  const scale = 450 / 160
  const at = (x: number) => Math.fround(x / scale)
  for (const sign of [-1, 1]) {
    const start = sign < 0 ? 750 : 315
    const release = (pixels: number) => rowRelease(at(start + sign * pixels) - at(start), 352)
    expect(rowRelease(sign * 104.75, 350)).toBe('close')
    expect(release(296)).toBe('close')
    expect(release(297)).toBe(sign < 0 ? 'left' : 'right')
    expect(rowRelease(sign * 225.25, 352)).toBe(sign < 0 ? 'left' : 'right')
    expect(rowRelease(sign * 24, 352, sign < 0 ? 'right' : 'left')).toBe('close')
  }
})

it('closes exposed actions without executing the opposite action', () => {
  expect(rowRelease(-310, 350, 'right')).toBe('close')
  expect(rowRelease(310, 350, 'left')).toBe('close')
  expect(rowRelease(3, 350, 'left')).toBe('left')
  expect(rowRelease(-190, 350, 'left')).toBe('swipeLeft')
})

it('allows vertical scrolling before capturing a horizontal gesture', () => {
  const start = { pageX: 9, pageY: 210 }
  expect(horizontalIntent(start, { pageX: 14, pageY: 211 })).toBe('pending')
  expect(horizontalIntent(start, { pageX: 24, pageY: 225 })).toBe('vertical')
  expect(horizontalIntent(start, { pageX: 29, pageY: 213 })).toBe('horizontal')
})

it('tracks and clamps the drawer both ways, including a reversal before release', () => {
  const panel = drawerWidth(384, 2.8125)
  expect([60, 190, 420, 150, 0, -8].map((x) => drawerOffset(x, panel, false))).toEqual([
    expect.closeTo(0.183),
    expect.closeTo(0.58),
    1,
    expect.closeTo(0.458),
    0,
    0,
  ])
  expect(drawerOffset(-130, panel, true)).toBeCloseTo(0.603)
  expect(drawerOffset(2, panel, true)).toBe(1)
})

it('flips the drawer at 30% of its panel width and keeps it otherwise', () => {
  for (const width of [320, 384, 600]) {
    const flip = width * 0.3
    expect(drawerRelease(flip, width, false)).toBe(true)
    expect(drawerRelease(flip - 0.01, width, false)).toBe(false)
    expect(drawerRelease(-flip, width, true)).toBe(false)
    expect(drawerRelease(-flip + 0.01, width, true)).toBe(true)
    expect(drawerRelease(-width, width, false)).toBe(false)
    expect(drawerRelease(width, width, true)).toBe(true)
    expect(drawerRelease(0, width, false)).toBe(false)
    expect(drawerRelease(0, width, true)).toBe(true)
  }
})

it('flips the A16 drawer at 277 px but not 276 px despite float32 touches', () => {
  const scale = 2.8125
  const width = drawerWidth(1080 / scale, scale)
  expect(width).toBe(922 / scale)
  const at = (x: number) => Math.fround(x / scale)
  for (const [start, sign, open] of [
    [12, 1, false],
    [960, -1, true],
  ] as const) {
    const release = (pixels: number) =>
      drawerRelease(at(start + sign * pixels) - at(start), width, open)
    expect(release(276)).toBe(open)
    expect(release(277)).toBe(!open)
  }
})

it('accepts 192 px in both directions on a 375 pt screen at 2x', () => {
  const panel = drawerWidth(375, 2)
  expect(panel).toBe(320)
  expect(drawerRelease(95.5, panel, false)).toBe(false)
  expect(drawerRelease(-95.5, panel, true)).toBe(true)
  expect(drawerRelease(96, panel, false)).toBe(true)
  expect(drawerRelease(-96, panel, true)).toBe(false)
})
