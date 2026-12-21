import { isDrag, type TouchPoint } from './hostTree'

export type SwipeSide = 'left' | 'right'
export const drawerFraction = 0.8535
export const drawerEdge = 24

/** Lock to the first clear axis. A vertical scroll must never finish as a task action. */
export function horizontalIntent(start: TouchPoint, at: TouchPoint) {
  const x = at.pageX - start.pageX
  const y = at.pageY - start.pageY
  if (isDrag(x, y)) return 'horizontal'
  return Math.abs(y) >= 10 ? 'vertical' : 'pending'
}

export const labeledActions = (width: number) => width >= 328

export type SwipeWidths = Readonly<Record<SwipeSide, number>>

export function railWidth(side: SwipeSide, width: number, widths?: SwipeWidths) {
  if (widths) return Math.min(widths[side], width * 0.72)
  if (side === 'right') return 108
  return labeledActions(width) ? 243 : Math.min(156, width * 0.72)
}

/** Minimum share of a row to reveal actions, or of the drawer to open or close it. */
const revealFraction = 0.3
// Native touch coordinates are float32. Allow one unit of relative precision
// when subtracting them so an exact 30% pull works in both directions.
const touchPrecision = 2 ** -23
const reveals = (distance: number, width: number) =>
  distance >= width * (revealFraction - touchPrecision)

export function rowRelease(dx: number, width: number, open?: SwipeSide) {
  // Closing an exposed row cannot accidentally complete or reschedule the task.
  if (open) {
    const outward = open === 'right' ? dx : -dx
    if (outward <= -24) return 'close'
    if (outward < width * 0.24) return open
  }
  const distance = Math.abs(dx)
  if (open ? distance < 32 : !reveals(distance, width)) return 'close'
  if (open || distance >= width * 0.64) return dx > 0 ? 'swipeRight' : 'swipeLeft'
  return dx > 0 ? 'right' : 'left'
}

// Match the percentage layout rounded to the nearest physical pixel.
export function drawerWidth(screen: number, scale: number) {
  return Math.round(screen * drawerFraction * scale) / scale
}

export function drawerOffset(dx: number, panelWidth: number, open: boolean) {
  return Math.max(0, Math.min(1, (open ? 1 : 0) + dx / panelWidth))
}

/** Whether the drawer shows at release: a pull of 30% of the panel toward the other state flips it. */
export function drawerRelease(dx: number, panelWidth: number, open: boolean) {
  return reveals(open ? -dx : dx, panelWidth) ? !open : open
}
