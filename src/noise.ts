import type { Data } from './model'

export const soundChoices = ['Off', 'White noise', 'Brown noise'] as const
export type Sound = (typeof soundChoices)[number]
export function focusSound(data: Data, now: number): Sound {
  const { timer, prefs } = data
  if (
    timer.rest ||
    timer.started === null ||
    (timer.mode === 'pomo' && now >= timer.started + 1000 * (timer.duration - timer.elapsed))
  )
    return 'Off'
  return soundChoices.find((s) => s === prefs.focusSound) ?? 'Off'
}

// Five seconds of mono PCM, generated locally. A low-pass filter gives brown
// noise its softer tone. Taper the ends to avoid a click at the loop boundary.
export function noiseWav(sound: Exclude<Sound, 'Off'>): Uint8Array {
  const rate = 22050
  const samples = rate * 5
  const bytes = new Uint8Array(44 + samples * 2)
  const wav = new DataView(bytes.buffer)
  const tag = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i)
  }
  tag(0, 'RIFF')
  wav.setUint32(4, bytes.length - 8, true)
  tag(8, 'WAVEfmt ')
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 1, true)
  wav.setUint32(24, rate, true)
  wav.setUint32(28, rate * 2, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  tag(36, 'data')
  wav.setUint32(40, samples * 2, true)
  let previous = 0
  for (let i = 0; i < samples; i++) {
    const white = Math.random() * 2 - 1
    previous = 0.985 * previous + white * 0.15
    const amplitude = sound === 'White noise' ? white : previous
    const envelope = Math.min(1, i / 64, (samples - 1 - i) / 64)
    wav.setInt16(44 + 2 * i, Math.round(9000 * envelope * Math.max(-1, Math.min(1, amplitude))), true)
  }
  return bytes
}
