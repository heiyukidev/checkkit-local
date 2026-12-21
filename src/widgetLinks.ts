import { Context, Data, Effect, Layer, type Scope } from 'effect'
import { applicationId } from 'expo-application'
import { Linking, Platform } from 'react-native'
import { widgetShortcut, type Shortcut } from './shortcuts'

class WidgetError extends Data.TaggedError('WidgetError')<{ operation: 'listen' | 'launch' }> {}

export class WidgetLinks extends Context.Service<
  WidgetLinks,
  {
    listen: (open: (route: Shortcut) => void) => Effect.Effect<void, WidgetError, Scope.Scope>
  }
>()('checkkit/WidgetLinks') {}

export const widgetLayer = Layer.succeed(WidgetLinks, {
  listen: (open) =>
    Effect.gen(function* () {
      const scheme = Platform.OS === 'android' ? applicationId : 'checkkit-local'
      function route(url: string | null) {
        const shortcut = url && widgetShortcut(url, scheme)
        if (shortcut) open(shortcut)
      }
      let initial = true
      yield* Effect.acquireRelease(
        Effect.try({
          try: () =>
            Linking.addEventListener('url', ({ url }) => {
              initial = false
              route(url)
            }),
          catch: () => new WidgetError({ operation: 'listen' }),
        }),
        (listener) => Effect.sync(() => listener.remove()),
      )
      const url = yield* Effect.tryPromise({
        try: () => Linking.getInitialURL(),
        catch: () => new WidgetError({ operation: 'launch' }),
      })
      if (initial) route(url ?? null)
    }),
})
