import { Effect, Fiber } from 'effect'
import { expect, it, vi } from 'vitest'
import { WidgetLinks, widgetLayer } from './widgetLinks'

const links = vi.hoisted(() => ({
  url: undefined as ((event: { url: string }) => void) | undefined,
  launch: vi.fn<() => Promise<string | null>>(),
}))
vi.mock('expo-application', () => ({ applicationId: 'com.example.checkkit.parity' }))
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Linking: {
    getInitialURL: links.launch,
    addEventListener: (_: string, receive: typeof links.url) => {
      links.url = receive
      return {
        remove: () => {
          links.url = undefined
        },
      }
    },
  },
}))

const scheme = 'com.example.checkkit.parity://widget/'
it('receives a cold start and later widget taps until the app unmounts', async () => {
  links.launch.mockResolvedValueOnce(scheme + 'today')
  const opened: string[] = []
  await Effect.runPromise(
    Effect.gen(function* () {
      const widgets = yield* WidgetLinks
      const listener = yield* Effect.forkScoped(widgets.listen((shortcut) => opened.push(shortcut)))
      yield* Fiber.join(listener)
      expect(opened).toEqual(['today'])
      links.url?.({ url: 'com.example.checkkit.offline://widget/add' })
      links.url?.({ url: scheme + 'add' })
      expect(opened).toEqual(['today', 'add'])
    }).pipe(Effect.scoped, Effect.provide(widgetLayer)),
  )
  expect(links.url).toBeUndefined()
})

it('preserves the latest tap when the initial URL arrives late', async () => {
  links.launch.mockImplementationOnce(async () => {
    links.url?.({ url: scheme + 'add' })
    return scheme + 'today'
  })
  const opened: string[] = []
  await Effect.runPromise(
    Effect.gen(function* () {
      const widgets = yield* WidgetLinks
      yield* widgets.listen((shortcut) => opened.push(shortcut))
    }).pipe(Effect.scoped, Effect.provide(widgetLayer)),
  )
  expect(opened).toEqual(['add'])
})
