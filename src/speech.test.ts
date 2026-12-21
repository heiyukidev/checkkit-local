import { Effect, Exit } from 'effect'
import { expect, it, vi } from 'vitest'
import { Speech, speechLayer } from './speech'

const load = vi.hoisted(() => vi.fn())
vi.mock('expo', () => ({ requireOptionalNativeModule: load }))

it('never loads the native recognizer while dictation is off', async () => {
  const exit = await Effect.runPromise(
    Effect.gen(function* () {
      const speech = yield* Speech
      yield* speech.cancel
      return yield* Effect.exit(speech.listen)
    }).pipe(Effect.provide(speechLayer)),
  )
  expect(exit).toStrictEqual(Exit.fail(expect.objectContaining({ code: 'E_UNAVAILABLE' })))
  expect(load).not.toHaveBeenCalled()
})
