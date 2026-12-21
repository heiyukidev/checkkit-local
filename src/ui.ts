import { View } from 'effect/ui'
import { change, type Model, type Msg, type Patch } from './model'
import type { TextStyle, ViewStyle } from 'react-native'
export type Node = View.Node<Msg>
export type Child = Node | string | false | null | undefined | readonly Child[]
export type Props = Record<string, unknown>
export type Events = {
  press?: Patch | (() => Patch)
  longPress?: Patch | ((left?: number, top?: number) => Patch)
  point?: (x: number, y: number, released: boolean) => Patch
  settled?: (offset: number) => Patch
  drag?: (dx: number, dy: number) => Patch
  change?: (value: string) => Patch
  submit?: Patch
  blur?: Patch
  focus?: Patch
  close?: Patch
  swipeLeft?: Patch
  swipeRight?: Patch
  swipeUp?: Patch
  swipeDown?: Patch
  /** A pull down from the top of a scroll; the host passes the clock it read at release. */
  refresh?: (now: number) => Patch
}
export function ui(h: Pick<View.Helper<Msg, {}>, 'el'>, m: Model) {
  const dark = m.data.prefs.theme === 'system' ? m.dark : m.data.prefs.theme === 'dark'
  const c = {
    bg: dark ? '#010101' : '#f5f5f5',
    card: dark ? '#1c1c1c' : '#ffffff',
    text: dark ? '#e2e2e2' : '#242424',
    sub: dark ? '#a1a1a1' : '#777777',
    muted: dark ? '#777777' : '#999999',
    line: dark ? '#363636' : '#e9e9e9',
    blue: m.data.prefs.accent,
    red: '#f45b61',
    dark,
  }
  function el(tag: string, props: Props = {}, events: Events = {}, ...children: Child[]): Node {
    let b = h.el(tag)
    const { key, ...attrs } = props
    if (tag === 'keyboard') {
      attrs.insetColor ??= c.card
      attrs.style = { ...(attrs.style as ViewStyle), backgroundColor: '#000000cc' }
    }
    if (key !== undefined) b = b.key(String(key))
    b = b.props(attrs)
    if (typeof attrs.testID === 'string') b = b.attr('id', attrs.testID)
    const { drag, point, settled, refresh, longPress, ...rest } = events
    const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
    const pair =
      (a: string, b: string, handler: (x: number, y: number, released: boolean) => Patch) =>
      (value: unknown) => {
        if (!value || typeof value !== 'object') return change({})
        const fields = value as Record<string, unknown>
        const x = fields[a],
          y = fields[b]
        return change(finite(x) && finite(y) ? handler(x, y, fields.released !== false) : {})
      }
    if (typeof longPress === 'function')
      b = b.on('longPress', (value: unknown) => {
        const pos = value as { pageX?: number; pageY?: number } | undefined
        return change(
          finite(pos?.pageX) && finite(pos?.pageY) ? longPress(pos.pageX, pos.pageY) : longPress(),
        )
      })
    else if (longPress) b = b.on('longPress', change(longPress))
    if (point) b = b.on('point', pair('x', 'y', point))
    if (drag) b = b.on('drag', pair('dx', 'dy', drag))
    if (settled) b = b.on('settled', (value: unknown) => change(finite(value) ? settled(value) : {}))
    if (refresh) b = b.on('refresh', (value: unknown) => change(finite(value) ? refresh(value) : {}))
    for (const [name, v] of Object.entries(rest))
      if (v)
        b = b.on(
          name,
          typeof v === 'function' ? (value: unknown) => change(v(String(value))) : change(v),
        )
    const flat: (Node | string)[] = []
    function append(item: Child) {
      if (Array.isArray(item)) item.forEach(append)
      else if (item) flat.push(item as Node | string)
    }
    children.forEach(append)
    return View.toNode(b.children(...flat))
  }
  const box = (style: ViewStyle, ...kids: Child[]) => el('view', { style }, {}, kids)
  const row = (style: ViewStyle, ...kids: Child[]) =>
    el('view', { className: 'flex-row items-center', style }, {}, kids)
  const text = (s: string, size = 16, color = c.text, style: TextStyle = {}, props: Props = {}) =>
    el('text', { style: { fontSize: size, color, ...style }, ...props }, {}, s)
  const icon = (name: string, size = 22, color = c.text, extra: Props = {}) =>
    el('icon', { name, size, color, strokeWidth: 1.75, ...extra })
  const press = (label: string, patch: Patch, style: ViewStyle, ...kids: Child[]) =>
    el(
      'press',
      { accessibilityRole: 'button', accessibilityLabel: label, testID: label, style },
      { press: patch },
      kids,
    )
  const button = (name: string, label: string, patch: Patch, color = c.text, size = 22) =>
    press(
      label,
      patch,
      { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
      icon(name, size, color),
    )
  const input = (
    value: string,
    placeholder: string,
    onChange: (s: string) => Patch,
    style: TextStyle = {},
    props: Props = {},
    events: Events = {},
  ) =>
    el(
      'input',
      {
        accessibilityLabel: placeholder,
        testID: placeholder,
        value,
        placeholder,
        placeholderTextColor: c.muted,
        style: { padding: 0, color: c.text, fontSize: 16, ...style },
        ...props,
      },
      { change: onChange, ...events },
    )
  const scroll = (...kids: Child[]) =>
    el(
      'scroll',
      {
        style: { flex: 1 },
        keyboardShouldPersistTaps: 'handled',
        contentContainerStyle: { paddingBottom: 96 },
      },
      {},
      kids,
    )
  const fab = (label: string, patch: Patch) =>
    press(
      label,
      patch,
      {
        position: 'absolute',
        right: 20,
        bottom: 12,
        backgroundColor: c.blue,
        width: 56,
        height: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 4,
      },
      icon('Plus', 34, 'white'),
    )
  const close: Patch = { panel: '', fields: {} }
  const layeredSheet = (dismiss: Patch, overlay: Child, ...kids: Child[]) =>
    el(
      'modal',
      {
        transparent: true,
        animationType: 'fade',
        visible: true,
        statusBarTranslucent: true,
        navigationBarTranslucent: true,
      },
      { close: dismiss },
      el(
        'keyboard',
        {
          behavior: 'padding',
          insetColor: overlay ? (dark ? '#0b0b0b' : '#666666') : c.card,
          style: { flex: 1, justifyContent: 'flex-end' },
        },
        {},
        press('Dismiss', dismiss, { flex: 1 }),
        box(
          {
            backgroundColor: c.card,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 16,
            paddingBottom: 28,
            maxHeight: '92%',
          },
          kids,
        ),
        overlay,
      ),
    )
  const sheet = (dismiss: Patch, ...kids: Child[]) => layeredSheet(dismiss, null, ...kids)
  return {
    layeredSheet,
    m,
    c,
    el,
    box,
    row,
    text,
    icon,
    press,
    button,
    input,
    scroll,
    fab,
    close,
    sheet,
  }
}
export type UI = ReturnType<typeof ui>
