import { Context, Data, Effect, Layer } from 'effect'
import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import { File, Paths } from 'expo-file-system'
import { noiseWav, type Sound } from './noise'

class PlaybackError extends Data.TaggedError('PlaybackError')<{ cause: unknown }> {}
function player() {
  let active: AudioPlayer | undefined
  let current: Sound = 'Off'
  return (sound: Sound) =>
    Effect.try({
      try: () => {
        if (current === sound) return
        current = 'Off'
        active?.remove()
        active = undefined
        if (sound === 'Off') return
        const file = new File(Paths.cache, sound === 'White noise' ? 'white.wav' : 'brown.wav')
        if (!file.exists || file.size !== 220544) file.writeSync(noiseWav(sound))
        active = createAudioPlayer({ uri: file.uri })
        active.loop = true
        active.volume = 0.25
        active.play()
        current = sound
      },
      catch: (cause) => new PlaybackError({ cause }),
    })
}
export class SoundPlayer extends Context.Service<SoundPlayer, ReturnType<typeof player>>()(
  'checkkit/SoundPlayer',
) {}
export const soundLayer = Layer.effect(
  SoundPlayer,
  Effect.acquireRelease(Effect.sync(player), (play) => Effect.ignore(play('Off'))),
)
