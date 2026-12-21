import { Context, Data, Effect, Layer } from 'effect'
import { requireOptionalNativeModule } from 'expo'

import { dictationEnabled } from './dictation'
import type { SpeechFailure } from './model'

function failure(cause: unknown): SpeechFailure {
  if (cause && typeof cause === 'object' && 'code' in cause) {
    const { code } = cause
    if (code === 'E_UNAVAILABLE' || code === 'E_CANCELLED' || code === 'E_PERMISSION') return code
  }
  return 'E_SPEECH'
}
type Recognizer = { start(): Promise<string>; cancel(): void }
class SpeechError extends Data.TaggedError('SpeechError')<{ code: SpeechFailure }> {}

export class Speech extends Context.Service<
  Speech,
  {
    listen: Effect.Effect<string, SpeechError>
    cancel: Effect.Effect<void>
  }
>()('checkkit/Speech') {}

export const speechLayer = Layer.sync(Speech, () => {
  const recognizer = dictationEnabled ? requireOptionalNativeModule<Recognizer>('CheckkitSpeech') : null
  return {
    listen: recognizer
      ? Effect.tryPromise({
          try: (signal) => {
            const cancel = () => recognizer.cancel()
            signal.addEventListener('abort', cancel, { once: true })
            return recognizer.start().finally(() => signal.removeEventListener('abort', cancel))
          },
          catch: (cause) => new SpeechError({ code: failure(cause) }),
        })
      : Effect.fail(new SpeechError({ code: 'E_UNAVAILABLE' })),
    cancel: Effect.sync(() => recognizer?.cancel()),
  }
})
