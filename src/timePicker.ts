import { hhmm, parseTime } from './editor-parse'
import type { Patch } from './model'
import type { Node, UI } from './ui'

export const clockFields = {
  clock: 'editor.clock',
  mode: 'editor.clockMode',
  unit: 'editor.clockUnit',
  time: 'editor.time',
} as const
const pad2 = (n: number) => String(n).padStart(2, '0')
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const fullTurn = Math.PI * 2

export function timePicker(
  u: UI,
  end: boolean,
  initialTime: string,
  cancel: Patch,
  confirm: (value: string | null) => Patch,
): Node {
  const { m, c, el, row, box, text, press } = u
  const { clock, mode, unit, time } = clockFields
  const fields = m.fields
  const is24 = m.data.prefs.time24
  const wheel = fields[mode] ? fields[mode] === 'wheel' : m.data.prefs.timeWheels === true
  const typing = fields[mode] === 'type'
  const showDial = !wheel && !typing
  const minutes = fields[unit] === 'minute'
  const current = fields[clock] || initialTime
  const [h, min] = current.split(':').map(Number)
  const period = h < 12 ? 0 : 12
  const displayHour = is24 ? h : h % 12 || 12
  const picked = typing ? parseTime(fields[time] || '') : current
  const update = (patch: Record<string, string>): Patch => ({ fieldsPatch: patch })
  const choose = (hour: number, minute: number, advance = false) =>
    update({ [clock]: hhmm(hour, minute), ...(advance ? { [unit]: 'minute' } : {}) })
  const type = update({ [mode]: 'type', [time]: current })
  const ok = picked ? confirm(picked) : {}
  const size = Math.max(150, Math.min(256, m.width - 78, m.height - 256))
  const center = size / 2
  const radius = center - 24
  const ring24 = is24 && !minutes
  const innerRingRadius = radius * 0.62
  const accent = c.blue
  const middle = { alignItems: 'center', justifyContent: 'center' } as const
  const hourAt = (n: number, inside: boolean) =>
    is24 ? (inside ? n || 12 : n ? n + 12 : 0) : n + period
  const digits = (value: string, isMinute: boolean) =>
    press(
      isMinute ? 'Choose minutes' : 'Choose hours',
      update({ [unit]: isMinute ? 'minute' : 'hour' }),
      { ...middle, width: 78, height: 64 },
      text(value, 40, accent, { fontWeight: '700', opacity: minutes === isMinute ? 1 : 0.63 }),
    )
  const header = () =>
    row(
      { ...middle, height: 64, paddingLeft: 4, paddingTop: 4 },
      digits(pad2(displayHour), false),
      text(':', 38, accent, { fontWeight: '600', opacity: 0.65, marginBottom: 5 }),
      digits(pad2(min), true),
      !is24 &&
        box(
          { marginLeft: -11 },
          [0, 12].map((p) =>
            press(
              p ? 'PM' : 'AM',
              choose((h % 12) + p, min),
              { height: 23, width: 42, ...middle },
              text(p ? 'PM' : 'AM', 14, accent, {
                fontWeight: '700',
                opacity: p === period ? 1 : 0.65,
              }),
            ),
          ),
        ),
    )
  function dial() {
    const handLength = ring24 && h >= 1 && h <= 12 ? innerRingRadius : radius
    const theta = minutes ? min * 6 : (h % 12) * 30
    const spot = (angle: number, r: number) => ({
      left: center + r * Math.sin(angle) - 22,
      top: center - r * Math.cos(angle) - 22,
    })
    const dot = minutes && min % 5 !== 0
    return el(
      'view',
      {
        testID: 'Time dial',
        style: {
          width: size,
          height: size,
          borderRadius: center,
          backgroundColor: c.dark ? '#26272d' : '#f1f3f9',
        },
      },
      {
        point: (x, y, released) => {
          const dx = x - center,
            dy = y - center
          const r = Math.hypot(dx, dy)
          if (r < 12 || r > center + 2) return {}
          const fraction = Math.atan2(dx, -dy) / fullTurn + 1
          return minutes
            ? choose(h, Math.round(fraction * 60) % 60)
            : choose(
                hourAt(Math.round(fraction * 12) % 12, ring24 && r < (radius + innerRingRadius) / 2),
                min,
                released,
              )
        },
      },
      el(
        'view',
        { pointerEvents: 'none', style: { width: size, height: size } },
        {},
        box({
          position: 'absolute',
          top: center - 3,
          left: center - 3,
          height: 6,
          width: 6,
          borderRadius: 3,
          backgroundColor: accent,
        }),
        box(
          {
            position: 'absolute',
            top: center - handLength,
            left: center - 0.65,
            width: 1.3,
            height: handLength * 2,
            transform: [{ rotate: theta + 'deg' }],
          },
          box({ height: handLength, backgroundColor: accent }),
        ),
        box(
          {
            position: 'absolute',
            ...spot((theta * fullTurn) / 360, handLength),
            ...middle,
            width: 40,
            height: 40,
            marginLeft: 2,
            marginTop: 2,
            borderRadius: 20,
            backgroundColor: accent,
          },
          dot && box({ width: 6, height: 6, borderRadius: 3, backgroundColor: 'white' }),
        ),
        range(ring24 ? 24 : 12).map((index) => {
          const i = index % 12
          const inside = index >= 12
          const number = minutes ? i * 5 : hourAt(i, inside)
          const selected = number === (minutes ? min : h)
          const label = minutes ? pad2(number) : is24 && !number ? '00' : String(number % 12 || 12)
          return press(
            (minutes ? 'Minute ' : 'Hour ') + number,
            minutes ? choose(h, number) : choose(number, min, true),
            {
              position: 'absolute',
              ...spot((i * fullTurn) / 12, inside ? innerRingRadius : radius),
              width: 44,
              height: 44,
              ...middle,
            },
            text(
              is24 && !minutes && number > 12 ? String(number) : label,
              inside ? 13 : 14,
              selected ? 'white' : c.text,
            ),
          )
        }),
      ),
    )
  }

  function column(name: string, labels: string[], value: number, select: (index: number) => Patch) {
    const step = name === 'Period' ? 36 : 42
    const repeat = labels.length > 2
    const items = repeat ? [...labels, ...labels, ...labels] : labels
    const selected = value + (repeat ? labels.length : 0)
    return el(
      'scroll',
      {
        key: name + selected,
        testID: name + ' wheel',
        showsVerticalScrollIndicator: false,
        style: { height: step * 4.65, width: 60, flexGrow: 0 },
        contentContainerStyle: { paddingVertical: step * 1.825 },
        snapToInterval: step,
        decelerationRate: 'fast',
        bounces: false,
        contentOffset: { x: 0, y: selected * step },
      },
      {
        settled: (offset) => {
          const index = Math.round(offset / step)
          if (!Number.isFinite(index)) return {}
          return select(Math.min(items.length - 1, Math.max(0, index)) % labels.length)
        },
      },
      items.map((label, i) => {
        const gap = Math.abs(i - selected)
        const period = name === 'Period'
        const edge = gap === 2
        return press(
          name + ' row ' + i,
          gap === 0 && repeat ? type : select(i % labels.length),
          { height: step, ...middle },
          text(label, gap === 0 ? (period ? 18 : 21) : period ? 15 : 18, c.text, {
            fontWeight: '600',
            transform: edge ? [{ translateY: i < selected ? 9 : -9 }, { scaleY: 0.55 }] : [],
            opacity: gap === 0 ? 1 : gap === 1 ? (period ? 0.35 : 0.5) : 0.23,
          }),
        )
      }),
    )
  }
  const wheels = () =>
    row(
      { height: 196, paddingTop: 30, ...middle },
      column(
        'Hour',
        range(is24 ? 24 : 12).map((i) => pad2(is24 ? i : i || 12)),
        is24 ? h : h % 12,
        (i) => choose(is24 ? i : i + period, min),
      ),
      text(':', 20),
      column('Minute', range(60).map(pad2), min, (i) => choose(h, i)),
      !is24 && column('Period', ['AM', 'PM'], period / 12, (i) => choose((h % 12) + i * 12, min)),
    )
  const input = () =>
    box(
      { height: 106, justifyContent: 'center', paddingHorizontal: 24 },
      u.input(
        fields[time] ?? '',
        'Type a time, like 9:30pm',
        (v) => update({ [time]: v }),
        {
          fontSize: 28,
          height: 58,
          borderBottomWidth: 1,
          borderColor: picked ? accent : c.red,
          textAlign: 'center',
        },
        { autoFocus: true, selectTextOnFocus: true, returnKeyType: 'done' },
        { submit: ok },
      ),
      !picked && text('Enter a time such as 9:30pm', 14, c.red, { textAlign: 'center' }),
    )
  const switchMode: Patch = {
    save: { prefs: { ...m.data.prefs, timeWheels: showDial } },
    fieldsPatch: {
      [mode]: !showDial ? 'dial' : 'wheel',
      ...(typing && picked ? { [clock]: picked } : {}),
    },
  }
  return el(
    'view',
    {
      accessibilityViewIsModal: true,
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        ...middle,
        backgroundColor: '#0009',
      },
    },
    {},
    press('Dismiss time', cancel, { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }),
    box(
      {
        width: Math.min(324, m.width - 32),
        borderRadius: 22,
        backgroundColor: c.dark ? '#242424' : 'white',
        paddingTop: 16,
        marginBottom: 13,
        paddingBottom: 16,
        elevation: 15,
      },
      press(
        'Type time',
        type,
        { height: 32, paddingHorizontal: 24, justifyContent: 'center' },
        text(end ? 'End time' : 'Time', 17, c.text, { fontWeight: '700' }),
      ),
      typing
        ? input()
        : wheel
          ? wheels()
          : box({ alignItems: 'center' }, header(), box({ marginTop: 20 }, dial())),
      row(
        { height: 56, marginTop: !showDial ? 16 : 12, paddingTop: 6, paddingHorizontal: 10 },
        u.button(
          !showDial ? 'Clock' : 'Keyboard',
          !showDial ? 'Use dial' : 'Use wheels',
          switchMode,
          c.sub,
          21,
        ),
        box({ flex: 1 }),
        press(
          'Back',
          cancel,
          { ...middle, height: 48, width: 68 },
          text('Cancel', 16, accent, { fontWeight: '600' }),
        ),
        press(
          'OK',
          ok,
          { ...middle, height: 48, width: 52 },
          text('OK', 16, picked ? accent : c.muted, { fontWeight: '600' }),
        ),
      ),
    ),
  )
}
