import { Context, Data, Effect, Layer } from 'effect'
import * as Updates from 'expo-updates'

class UpdateError extends Data.TaggedError('UpdateError')<{}> {}

export class AppUpdates extends Context.Service<
  AppUpdates,
  {
    version?: string
    download: Effect.Effect<void, UpdateError>
  }
>()('checkkit/AppUpdates') {}

export const updateLayer = Layer.sync(AppUpdates, () => {
  const available = !__DEV__ && Updates.isEnabled && !!Updates.channel
  const source =
    Updates.isEmbeddedLaunch || !Updates.updateId
      ? 'Built in'
      : 'Update ' + Updates.updateId.slice(0, 8)
  return {
    version: available ? Updates.runtimeVersion + ' · ' + source : undefined,
    // Fetch checks compatibility and caches a new bundle for the next launch.
    // The effect takes no notebook data and never interrupts a draft with a reload.
    download: Effect.tryPromise({
      try: () => Updates.fetchUpdateAsync(),
      catch: () => new UpdateError(),
    }).pipe(Effect.asVoid),
  }
})
