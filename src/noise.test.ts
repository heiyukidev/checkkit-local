import { expect, it } from 'vitest'
import { focusSound, noiseWav } from './noise'
import { fresh } from './initial'

it('synthesizes local 16-bit mono audio with a seamless loop boundary', () => {
  for (const sound of ['White noise', 'Brown noise'] as const) {
    const bytes = noiseWav(sound)
    const header = new DataView(bytes.buffer)
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
    expect(header.getUint32(24, true)).toBe(22050)
    expect(header.getUint32(40, true)).toBe(bytes.length - 44)
    expect(header.getInt16(44, true)).toBe(0)
    expect(header.getInt16(bytes.length - 2, true)).toBe(0)
    expect(bytes.slice(44).some((b) => b !== 0)).toBe(true)
  }
})
it('only plays when enabled and focusing, including after a cold launch', () => {
  const data = fresh(1000)
  data.timer.started = 1000
  expect(focusSound(data, 2000)).toBe('Off')
  data.prefs.focusSound = 'Brown noise'
  expect(focusSound(data, 2000)).toBe('Brown noise')
  expect(focusSound(data, 1000 + data.timer.duration * 1000)).toBe('Off')
  data.timer.rest = true
  expect(focusSound(data, 2000)).toBe('Off')
  data.timer.started = null
  data.timer.rest = false
  expect(focusSound(data, 2000)).toBe('Off')
})
