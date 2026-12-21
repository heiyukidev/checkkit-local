import { Effect } from 'effect'
import { TestHost } from 'effect/ui/testing'
import { expect, it, vi } from 'vitest'
import { fire, ready, run } from './appTestHost'
import { change } from './model'
import { Speech, speechLayer } from './speech'

// The enabled path stays covered while dictation is switched off in every build.
const native = vi.hoisted(() => ({
  start: vi.fn(async () => 'Buy pears'),
  cancel: vi.fn(),
  load: vi.fn(),
}))
vi.mock('./dictation', () => ({ dictationEnabled: true }))
vi.mock('expo', () => ({
  requireOptionalNativeModule: (name: string) => {
    native.load(name)
    return { start: native.start, cancel: native.cancel }
  },
}))

it('loads the on-device recognizer only when dictation is on', async () => {
  const transcript = await Effect.runPromise(
    Effect.gen(function* () {
      return yield* (yield* Speech).listen
    }).pipe(Effect.provide(speechLayer)),
  )
  expect(transcript).toBe('Buy pears')
  expect(native.load).toHaveBeenCalledWith('CheckkitSpeech')
})

it('waits for a dictation result, then lets the user review and edit before saving', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      const before = root.model()!.data
      yield* fire(root, 'Add task')
      yield* fire(root, 'Dictate task')
      expect(root.emitted.at(-1)?.speech).toBe('listen')
      expect(root.text()).toContain('Listening on this device')
      root.send(change({ speechResult: { transcript: '   Buy pears tomorrow at 9am ' } }))
      yield* TestHost.settle
      expect(root.model()?.editor?.title).toBe('Buy pears tomorrow at 9am')
      expect(root.model()?.data).toBe(before)
      yield* fire(root, 'What would you like to do?', 'Buy apples tomorrow at 9am')
      yield* fire(root, 'Add task')
      expect(root.model()?.data.tasks[0]).toMatchObject({
        title: 'Buy apples',
        date: '2026-12-13',
        time: '09:00',
      })
    }),
  ))

it('keeps the typed title when a cancelled or interrupted dictation returns late', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      yield* fire(root, 'Add task')
      for (const id of ['Cancel dictation', 'Date', 'What would you like to do?']) {
        yield* fire(root, 'Dictate task')
        yield* fire(root, id, id === 'What would you like to do?' ? 'My draft' : undefined)
        expect(root.emitted.at(-1)?.speech).toBe('cancel')
        root.send(change({ speechResult: { transcript: 'Late transcript' } }))
        yield* TestHost.settle
        expect(root.model()?.editor?.title).not.toContain('Late')
        if (id === 'Date') {
          root.send(change({ panel: '' }))
          yield* TestHost.settle
        }
      }
      expect(root.model()?.editor?.title).toBe('My draft')
    }),
  ))

it('keeps quick entry usable without microphone permission or an installed speech model', () =>
  run((root) =>
    Effect.gen(function* () {
      yield* ready(root)
      yield* fire(root, 'Add task')
      yield* fire(root, 'Description', 'Keep this note')
      for (const code of ['E_PERMISSION', 'E_UNAVAILABLE', 'E_SPEECH'] as const) {
        yield* fire(root, 'Dictate task')
        root.send(change({ speechResult: { code } }))
        yield* TestHost.settle
        expect(root.text().toLowerCase()).toContain('type your task')
        expect(root.model()?.editor?.notes).toBe('Keep this note')
      }
      yield* fire(root, 'What would you like to do?', 'Typed task')
      yield* fire(root, 'Add task')
      expect(root.model()?.data.tasks[0].notes).toBe('Keep this note')
    }),
  ))
